FROM node:22-alpine

LABEL org.opencontainers.image.title="Fera Terra C++23 Polymarket & Hyperliquid Simulator MCP" \
      org.opencontainers.image.description="Zero-dependency MCP stdio server, Streamable HTTP bridge, trading skill installer, and ESM SDK for Fera Terra." \
      org.opencontainers.image.url="https://feraterra.app" \
      org.opencontainers.image.source="https://github.com/FeraTerra/feraterra-mcp" \
      org.opencontainers.image.version="5.0.0" \
      org.opencontainers.image.licenses="MIT" \
      io.modelcontextprotocol.server.name="io.github.FeraTerra/feraterra-mcp"

ENV NODE_ENV=production

WORKDIR /app

COPY --chown=node:node package.json README.md LICENSE ./
COPY --chown=node:node bin/ ./bin/
COPY --chown=node:node src/ ./src/
COPY --chown=node:node skills/ ./skills/

RUN chmod 0755 /app/bin/feraterra-mcp.mjs

USER node

ENTRYPOINT ["node", "/app/bin/feraterra-mcp.mjs"]
