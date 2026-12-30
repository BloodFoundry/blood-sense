# Verification

Run `blood test` for the parser and `npm test` for MCP integration. Run `npm run test:matrix` to send 50 pairs of faulty and corrected programs through the local server. A pair passes when the first check returns a compiler diagnostic and the second returns a clean result. No model generates or grades these edits.
