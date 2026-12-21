import type { NextConfig } from "next";

// Cabeçalhos de segurança que não mudam o comportamento do app.
// Uma política completa de scripts e imagens (CSP) ficou de fora de propósito: ela precisa ser
// testada com os domínios da Meta, da Zernio e do Supabase antes de entrar.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // frame-ancestors: ninguém embute o CRM em outro site; base-uri e object-src fecham brechas de injeção.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
  // O gravador de voz usa o microfone e o envio de localização usa o GPS; o resto fica desligado.
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(self), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  devIndicators: false,
  // O app não usa next/image (só <img>), então o endpoint /_next/image fica desligado:
  // as falhas críticas do Next 15 em otimização de imagem (SVG e AVIF) perdem a porta de entrada.
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
