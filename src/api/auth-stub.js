/**
 * Stub temporal de autenticación (AGENTS.md §8).
 * TODO(C): reemplazar por el middleware JWT real de /src/auth/
 * (verificación de firma, expiración y roles: usuario|agente|senior|admin).
 *
 * NODE_ENV se lee en cada petición para que los tests puedan alternar entorno.
 */
export function authStub(req, res, next) {
  const autorizacion =
    req.get?.('Authorization') ?? req.headers?.authorization ?? '';
  const bearer = /^Bearer\s+\S+/i.test(autorizacion);

  if (process.env.NODE_ENV === 'production' && !bearer) {
    return res.status(401).json({ error: 'NO_AUTENTICADO' });
  }

  req.user = { rol: 'agente', id: 'dev' };
  console.warn('[auth-stub] desarrollo sin JWT');
  return next();
}

export default authStub;
