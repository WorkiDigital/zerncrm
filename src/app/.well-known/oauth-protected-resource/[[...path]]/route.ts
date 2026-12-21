import { generateProtectedResourceMetadata, getPublicOrigin, metadataCorsOptionsRequestHandler } from 'mcp-handler';
import { authIssuer } from '@/lib/server/mcp-auth';

/**
 * Descoberta OAuth (RFC 9728): diz ao cliente MCP qual é o recurso protegido (a rota /api/mcp) e
 * quem emite os tokens (o Supabase Auth do projeto). Responde no endereço curto e no endereço com
 * o caminho do recurso, porque os clientes tentam os dois. Nada aqui é secreto.
 */
export function GET(req: Request): Response {
  const issuer = authIssuer();
  if (!issuer) return Response.json({ error: 'Supabase não configurado.' }, { status: 503 });
  const metadata = generateProtectedResourceMetadata({
    authServerUrls: [issuer],
    resourceUrl: `${getPublicOrigin(req)}/api/mcp`,
    additionalMetadata: { resource_name: 'Zerncrm', bearer_methods_supported: ['header'] },
  });
  return Response.json(metadata, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Cache-Control': 'max-age=3600',
    },
  });
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
