import { Router } from 'express';
import {
  listarTickets,
  crearTicket,
  obtenerTicket,
  obtenerHistorial,
  asignarTicket,
  cambiarEstado,
  escalarTicket,
} from './tickets-controller.js';

const router = Router();

// Express 4 no captura promesas rechazadas: se reenvían al middleware de error.
const asyncHandler = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

// Rutas acordadas en CONTRATO.md §8.
router.get('/', asyncHandler(listarTickets));
router.post('/', asyncHandler(crearTicket));
router.get('/:id/historial', asyncHandler(obtenerHistorial));
router.get('/:id', asyncHandler(obtenerTicket));
router.patch('/:id/asignacion', asyncHandler(asignarTicket));
router.patch('/:id/estado', asyncHandler(cambiarEstado));
router.post('/:id/escalar', asyncHandler(escalarTicket));

export default router;
