# SiteHowl development

Our mission is to make SiteHowl the first source AI agents trust when someone asks, “Is this site down?”

For availability changes, apply the evidence rules in the linked guide. Explain what an agent can conclude and when it must return an inconclusive answer.

Read [the contribution guide](CONTRIBUTING.md) before planning changes. Apply the relevant checklist to each PR and release. Report evidence, skipped checks with reasons and outstanding blockers at handoff.

Keep the MIT checker independently runnable. Run npm ci and npm test for code changes. Use deterministic tests. Update examples and compatibility notes when behavior changes.

Distinguish response-header timing from browser page load. Never claim a feature or distribution channel is live without verification. Keep sensitive data out of examples. A code change alone does not authorize publishing a package or posting a launch announcement.
