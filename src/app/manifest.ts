import type { MetadataRoute } from 'next';

/** Faz o Zerncrm instalável (iPhone: Compartilhar > Adicionar à Tela de Início), requisito das notificações no celular. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Zerncrm',
    short_name: 'Zerncrm',
    description: 'CRM de WhatsApp com pipeline de leads',
    lang: 'pt-BR',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#b8893a',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
