//! Model output is bounded text suggestions. It cannot introduce executable authority.
use super::{
    context::Bundle,
    template::{Message, Template},
};
use crate::{Error, ErrorKind, Result};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
#[schemars(rename = "AiCandidate")]
pub struct Candidate {
    pub message: Message,
    pub rationale: String,
    pub summary: String,
    pub concerns: Vec<String>,
    /// Model-reported attribution, not independent proof of semantic analysis.
    pub covered_chunks: Vec<String>,
}
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
struct Reply {
    #[schemars(length(min = 1, max = 1))]
    candidates: Vec<Candidate>,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[schemars(rename = "AiValidatedCandidate")]
pub struct Validated {
    pub candidate: Candidate,
    pub valid: bool,
    pub validation_errors: Vec<String>,
    pub unreported_chunks: Vec<String>,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
#[schemars(rename = "AiCandidateSet")]
pub struct CandidateSet {
    /// Validated plain-text draft, preserving the model's line breaks for the editor.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub draft_text: Option<String>,
    pub model: String,
    pub elapsed_ms: u64,
    pub input_tokens: Option<u64>,
    pub output_tokens: Option<u64>,
    pub context_fingerprint: String,
    pub snapshot_fingerprint: String,
    pub context_complete: bool,
    pub candidates: Vec<Validated>,
    pub warnings: Vec<String>,
}
#[derive(Clone)]
pub(crate) struct Rules {
    pub template: Template,
    pub context: Bundle,
    pub snapshot: String,
    pub profile_id: String,
    pub profile_revision: String,
}
fn invalid() -> Error {
    Error::with_kind(
        ErrorKind::InvalidData,
        "The AI returned an invalid commit-message response. Try again.",
    )
}
fn safe(value: &str, max: usize) -> bool {
    value.len()<=max && !value.chars().any(|c| (c.is_control() && c!='\n' && c!='\t') || matches!(c,'\u{061c}'|'\u{200e}'|'\u{200f}'|'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
}
pub(crate) fn chunk_ids(context: &Bundle) -> Result<BTreeSet<String>> {
    let value: serde_json::Value = serde_json::from_str(&context.payload)?;
    value["chunks"]
        .as_array()
        .ok_or_else(invalid)?
        .iter()
        .map(|c| c["id"].as_str().map(str::to_owned).ok_or_else(invalid))
        .collect()
}
pub(crate) fn response_schema(context: &Bundle) -> Result<serde_json::Value> {
    let mut schema = serde_json::to_value(schemars::schema_for!(Reply))?;
    let ids = chunk_ids(context)?;
    // Constrain attribution to IDs in this request, rather than asking the model
    // to reproduce arbitrary identifiers correctly without a schema.
    schema["$defs"]["AiCandidate"]["properties"]["covered_chunks"]["items"] = if ids.is_empty() {
        serde_json::json!({"type":"string"})
    } else {
        serde_json::json!({"type":"string", "enum":ids})
    };
    Ok(schema)
}
fn unfenced_draft(text: &str) -> &str {
    let Some((opening, rest)) = text.trim().split_once('\n') else {
        return text;
    };
    let fence_len = opening.bytes().take_while(|&byte| byte == b'`').count();
    if fence_len < 3 || opening[fence_len..].contains('`') {
        return text;
    }
    let (message, closing) = rest.rsplit_once('\n').unwrap_or(("", rest));
    if closing.trim() == &opening[..fence_len] {
        message
    } else {
        text
    }
}
impl Rules {
    pub(crate) fn validate_message(
        &self,
        completion: &super::provider::Completion,
    ) -> Result<CandidateSet> {
        let text = completion.content.replace("\r\n", "\n");
        if !safe(&text, 65536) {
            return Err(invalid());
        }
        let text = unfenced_draft(&text);
        let (subject, body) = text.trim().split_once('\n').unwrap_or((text.trim(), ""));
        if subject.trim().is_empty() {
            return Err(invalid());
        }
        if subject.len() > 16384 || body.len() > 16384 {
            return Err(invalid());
        }
        // Fill with AI supplies an editable draft. Template style/subject-length
        // preferences do not make a successfully generated Git message invalid.
        let bulk = self.context.is_bulk()?;
        Ok(CandidateSet {
            draft_text: (!bulk).then(|| text.to_owned()),
            model: completion.model.clone(),
            elapsed_ms: completion.elapsed_ms,
            input_tokens: completion.input_tokens,
            output_tokens: completion.output_tokens,
            context_fingerprint: self.context.fingerprint.clone(),
            snapshot_fingerprint: self.snapshot.clone(),
            context_complete: self.context.complete,
            candidates: vec![Validated {
                candidate: Candidate {
                    message: Message {
                        subject: self.context.draft_subject(subject.trim())?,
                        body: if bulk {
                            self.context.draft_body(body.trim())?
                        } else {
                            body.trim().into()
                        },
                    },
                    rationale: String::new(),
                    summary: String::new(),
                    concerns: vec![],
                    covered_chunks: vec![],
                },
                valid: true,
                validation_errors: vec![],
                unreported_chunks: chunk_ids(&self.context)?.into_iter().collect(),
            }],
            warnings: self.context.warnings.clone(),
        })
    }

    pub(crate) fn validate(
        &self,
        completion: &super::provider::Completion,
    ) -> Result<CandidateSet> {
        let text = &completion.content;
        if text.len() > 65536 {
            return Err(invalid());
        }
        let reply: Reply = serde_json::from_str(text).map_err(|_| invalid())?;
        if reply.candidates.is_empty() || reply.candidates.len() > 3 {
            return Err(invalid());
        }
        let expected = chunk_ids(&self.context)?;
        let mut distinct = BTreeSet::new();
        let mut candidates = Vec::new();
        for mut candidate in reply.candidates {
            candidate.message.subject = self.context.draft_subject(&candidate.message.subject)?;
            candidate.message.body = self.context.draft_body(&candidate.message.body)?;
            if candidate.rationale.trim().is_empty()
                || candidate.summary.trim().is_empty()
                || !safe(&candidate.rationale, 4096)
                || !safe(&candidate.summary, 4096)
                || candidate.concerns.len() > 16
                || candidate.concerns.iter().any(|c| !safe(c, 1024))
                || candidate.covered_chunks.len() > 8192
            {
                return Err(invalid());
            }
            let normalized = candidate
                .message
                .text()
                .split_whitespace()
                .map(str::to_lowercase)
                .collect::<Vec<_>>()
                .join(" ");
            if !distinct.insert(normalized) {
                return Err(invalid());
            }
            let claimed = candidate
                .covered_chunks
                .iter()
                .cloned()
                .collect::<BTreeSet<_>>();
            if claimed.len() != candidate.covered_chunks.len() || !claimed.is_subset(&expected) {
                return Err(invalid());
            }
            let validation_errors = self
                .template
                .check_message(&candidate.message)
                .err()
                .map(|e| vec![e.to_string()])
                .unwrap_or_default();
            let unreported_chunks = expected.difference(&claimed).cloned().collect();
            candidates.push(Validated {
                valid: validation_errors.is_empty(),
                candidate,
                validation_errors,
                unreported_chunks,
            });
        }
        let mut warnings = self.context.warnings.clone();
        warnings.push("Coverage IDs and rationale are model reports, not verified facts. Review accuracy and meaningful differences; no confidence score or write authority is inferred.".into());
        Ok(CandidateSet {
            draft_text: None,
            model: completion.model.clone(),
            elapsed_ms: completion.elapsed_ms,
            input_tokens: completion.input_tokens,
            output_tokens: completion.output_tokens,
            context_fingerprint: self.context.fingerprint.clone(),
            snapshot_fingerprint: self.snapshot.clone(),
            context_complete: self.context.complete,
            candidates,
            warnings,
        })
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn rules() -> Rules {
        Rules {
            template: Template::default(),
            context: super::super::context::prepare(
                vec![super::super::context::Fragment {
                    kind: super::super::context::Kind::SelectedDiff,
                    origin: "x".into(),
                    bytes: b"+change\n".to_vec(),
                }],
                &Default::default(),
            )
            .unwrap(),
            snapshot: "snapshot".into(),
            profile_id: "profile".into(),
            profile_revision: "revision".into(),
        }
    }
    #[test]
    fn strips_only_a_matched_outer_fence_from_ai_drafts() {
        let message = "docs: explain `git log`\n\nExample:\n```sh\ngit log\n```";
        for opening in ["```", "```markdown"] {
            let wrapped = format!("\n{opening}\n{message}\n```\n");
            let result = rules()
                .validate_message(&super::super::provider::Completion {
                    model: "fixture".into(),
                    content: wrapped.replace('\n', "\r\n"),
                    elapsed_ms: 1,
                    input_tokens: None,
                    output_tokens: None,
                })
                .unwrap();
            assert_eq!(result.draft_text.as_deref(), Some(message));
            assert_eq!(
                result.candidates[0].candidate.message.subject,
                "docs: explain `git log`"
            );
        }
        assert_eq!(unfenced_draft(message), message);
        assert_eq!(unfenced_draft("```\nunfinished"), "```\nunfinished");
        assert_eq!(unfenced_draft("```\n```"), "");
    }
    #[test]
    fn bulk_commit_strips_outer_fences_from_shared_and_per_repository_messages() {
        let repository_rules = rules();
        let mut shared_rules = repository_rules.clone();
        let mut payload: serde_json::Value =
            serde_json::from_str(&shared_rules.context.payload).unwrap();
        payload["bulk"] = true.into();
        shared_rules.context.payload = payload.to_string();

        // The Bulk Commit form test replays these same native response fields.
        let cases: serde_json::Value = serde_json::from_str(include_str!(
            "../../../desktop/src/views/__fixtures__/bulk-ai-fenced-drafts.json"
        ))
        .unwrap();
        for (id, case) in cases.as_object().unwrap() {
            let rules = if id == "global" {
                &shared_rules
            } else {
                &repository_rules
            };
            let result = rules
                .validate_message(&super::super::provider::Completion {
                    model: "fixture".into(),
                    content: case["raw"].as_str().unwrap().into(),
                    elapsed_ms: 1,
                    input_tokens: None,
                    output_tokens: None,
                })
                .unwrap();
            assert_eq!(
                serde_json::json!(result.candidates[0].candidate.message),
                case["message"]
            );
            assert_eq!(serde_json::json!(result.draft_text), case["draft_text"]);
        }
    }
    #[test]
    fn streamed_drafts_accept_long_subjects_without_hidden_template_rejection() {
        let r = rules();
        let subject =
            "docs: update design documents and handoff prompts for Interstellar Executive";
        assert_eq!(subject.chars().count(), 76);
        let message = Message {
            subject: subject.into(),
            body: String::new(),
        };
        assert!(r.template.check_message(&message).is_err());
        let result = r
            .validate_message(&super::super::provider::Completion {
                model: "fixture-model".into(),
                content: subject.into(),
                elapsed_ms: 400,
                input_tokens: Some(6431),
                output_tokens: Some(14),
            })
            .unwrap();
        assert!(result.candidates[0].valid);
        assert!(result.candidates[0].validation_errors.is_empty());
        assert_eq!(result.candidates[0].candidate.message.subject, subject);
    }
    impl Rules {
        fn text(&self, text: &str) -> Result<CandidateSet> {
            self.validate(&super::super::provider::Completion {
                model: "fixture-model".into(),
                content: text.into(),
                elapsed_ms: 1,
                input_tokens: None,
                output_tokens: None,
            })
        }
    }
    fn reply(subject: &str) -> serde_json::Value {
        serde_json::json!({"candidates":[{"message":{"subject":subject,"body":""},"rationale":"Describe the change", "summary":"One selected change", "concerns":[],"covered_chunks":["f1.1"]}]})
    }
    #[test]
    fn validates_message_rules_and_preserves_model_attribution_without_authority() {
        let r = rules();
        let good = r.text(&reply("fix: preserve changes").to_string()).unwrap();
        assert!(good.candidates[0].valid);
        assert!(good.candidates[0].unreported_chunks.is_empty());
        assert_eq!(good.snapshot_fingerprint, "snapshot");
        let bad = r
            .text(&reply("invalid conventional format").to_string())
            .unwrap();
        assert!(!bad.candidates[0].valid);
        assert!(!bad.candidates[0].validation_errors.is_empty());
    }
    #[test]
    fn rejects_injected_commands_unknown_provenance_duplicates_and_excess_candidates() {
        let r = rules();
        let mut value = reply("fix: safe text");
        value["commands"] = serde_json::json!(["git push"]);
        assert!(r.text(&value.to_string()).is_err());
        let mut value = reply("fix: safe text");
        value["candidates"][0]["covered_chunks"] = serde_json::json!(["invented"]);
        assert!(r.text(&value.to_string()).is_err());
        let mut value = reply("fix: safe text");
        let c = value["candidates"][0].clone();
        value["candidates"].as_array_mut().unwrap().push(c);
        assert!(r.text(&value.to_string()).is_err());
        assert!(r.text("{\"candidates\":[]}").is_err());
        assert!(r.text("```json\n{}\n```").is_err());
    }
    #[test]
    fn incomplete_attribution_is_explicit_and_controls_cannot_enter_candidate_metadata() {
        let r = rules();
        let mut value = reply("fix: safe text");
        value["candidates"][0]["covered_chunks"] = serde_json::json!([]);
        let result = r.text(&value.to_string()).unwrap();
        assert_eq!(result.candidates[0].unreported_chunks, vec!["f1.1"]);
        value["candidates"][0]["rationale"] = serde_json::json!("unsafe\u{202e}text");
        assert!(r.text(&value.to_string()).is_err());
    }
}
