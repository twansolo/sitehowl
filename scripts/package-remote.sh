#!/bin/sh
set -eu
cd "$(dirname "$0")/../plugins/sitehowl-remote"
archive="$PWD/../../sitehowl-remote-0.1.0.zip"
if [ -e "$archive" ]; then echo "Move the existing archive before rebuilding." >&2; exit 1; fi
zip -X "$archive" .claude-plugin/plugin.json .cursor-plugin/plugin.json .antigravity-plugin/plugin.json mcp_config.json gemini-extension.json GUIDE.md README.md LICENSE skills/availability/SKILL.md clients/codex.toml clients/grok.json clients/openai.json clients/remote.json clients/vscode.json
unzip -tq "$archive"
