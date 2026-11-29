import type { Cliente, Perfil } from './types';

export function avatarCliente(c: Pick<Cliente, 'id' | 'nombre' | 'foto_url'>) {
  const foto = c.foto_url ?? '';
  const src = /^\/api\/(?:admin\/)?clientes\/\d+\/foto\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(foto) || /^https:\/\//i.test(foto)
    ? foto.replace(/^\/api\/admin\/clientes\//, '/api/clientes/') : undefined;
  return { identidad: `cliente:${c.id}`, nombre: c.nombre, src };
}

export function avatarPersona(p: Pick<Perfil, 'id' | 'nombre'> & { foto_path?: string | null }) {
  return { identidad: `persona:${p.id}`, nombre: p.nombre, src: p.foto_path || undefined };
}

export const opcionCliente = (c: Parameters<typeof avatarCliente>[0]) => ({ valor: c.id, etiqueta: c.nombre, avatar: avatarCliente(c) });
export const opcionPersona = (p: Parameters<typeof avatarPersona>[0]) => ({ valor: p.id, etiqueta: p.nombre, avatar: avatarPersona(p) });
