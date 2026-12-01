import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-soporteya';

export function authStub(req, res, next) {
  // 1. Permitir desarrollo sin token para no romper los tests de A
  if (process.env.NODE_ENV === 'development' && !req.headers.authorization) {
    req.user = { rol: 'agente', id: 'dev' };
    console.warn('[auth-stub] desarrollo sin JWT');
    return next();
  }


  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'NO_AUTENTICADO' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token no válido' });
  }
}

export default authStub;