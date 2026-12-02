// Fotos de perfil: 10 personagenzinhos desenhados em SVG (originais do jogo). null = silhueta (ainda sem foto).
const PELE = ['#f2c7a5', '#d9a47c', '#a8714a', '#7a4b2c', '#f6d2b8'];
const rosto = (pele, extra = '') => `
  <circle cx="32" cy="36" r="17" fill="${pele}"/>
  <circle cx="26" cy="35" r="2.4" fill="#1d1a19"/><circle cx="38" cy="35" r="2.4" fill="#1d1a19"/>
  <circle cx="26.8" cy="34.2" r=".8" fill="#fff"/><circle cx="38.8" cy="34.2" r=".8" fill="#fff"/>
  <circle cx="22" cy="40" r="2.6" fill="#ff8a7a" opacity=".45"/><circle cx="42" cy="40" r="2.6" fill="#ff8a7a" opacity=".45"/>
  <path d="M27 42 Q32 46.5 37 42" stroke="#5a2a20" stroke-width="2" fill="none" stroke-linecap="round"/>${extra}`;
const corpo = (cor) => `<path d="M12 64 Q14 50 32 50 Q50 50 52 64Z" fill="${cor}"/>`;

export const AVATAR_NOMES = ['Pescador', 'Mergulhador', 'Pirata', 'Boné', 'Gorro', 'DJ', 'Moicano', 'Majestade', 'Florzinha', 'Robô'];
const DESENHOS = [
  // 0 pescador: chapéu de pesca com anzol
  () => `<rect width="64" height="64" fill="#2d6a7a"/>${corpo('#e88a2b')}${rosto(PELE[0])}
    <path d="M12 27 Q32 18 52 27 L48 30 Q32 25 16 30Z" fill="#c9b27a"/><path d="M19 27 Q20 13 32 12 Q44 13 45 27Z" fill="#d8c48c"/>
    <rect x="19" y="23" width="26" height="3" fill="#7a5a33"/><path d="M41 18 v5 q0 3 -3 3" stroke="#bbb" stroke-width="1.3" fill="none"/>`,
  // 1 mergulhador: capacete de escafandro
  () => `<rect width="64" height="64" fill="#123a52"/>${corpo('#c9a032')}
    <circle cx="32" cy="34" r="22" fill="#b8892e"/><circle cx="32" cy="34" r="15" fill="#8fd3e8"/>
    <g transform="translate(0,-1) scale(1)">${rosto(PELE[1]).replace('r="17"', 'r="12"').replace(/cx="22"/g, 'cx="25"').replace(/cx="42"/g, 'cx="39"')}</g>
    <circle cx="32" cy="34" r="15" fill="#bfeaff" opacity=".25"/>${[0, 90, 180, 270].map((a) => `<circle cx="${32 + Math.cos(a * Math.PI / 180) * 18.5}" cy="${34 + Math.sin(a * Math.PI / 180) * 18.5}" r="2" fill="#6e5218"/>`).join('')}`,
  // 2 pirata: bandana e tapa-olho
  () => `<rect width="64" height="64" fill="#3b2f5c"/>${corpo('#e8e2d0')}${rosto(PELE[2])}
    <path d="M14 30 Q16 15 32 15 Q48 15 50 30 Q32 24 14 30Z" fill="#c8312b"/>${[20, 28, 36, 44].map((x) => `<circle cx="${x}" cy="22" r="1.5" fill="#fff"/>`).join('')}
    <path d="M48 26 l7 4 l-6 2Z" fill="#c8312b"/><circle cx="38" cy="35" r="4" fill="#111"/><path d="M22 29 L44 37" stroke="#111" stroke-width="1.4"/>`,
  // 3 boné virado
  () => `<rect width="64" height="64" fill="#3f8a4f"/>${corpo('#2f5fb3')}${rosto(PELE[3])}
    <path d="M15 31 Q15 16 32 16 Q49 16 49 31Z" fill="#2f5fb3"/><path d="M15 29 Q8 27 6 31 Q12 33 18 31Z" fill="#244a8c"/><circle cx="32" cy="17" r="2" fill="#244a8c"/>`,
  // 4 gorro com pompom
  () => `<rect width="64" height="64" fill="#7a3550"/>${corpo('#3d8f8a')}${rosto(PELE[4])}
    <path d="M15 30 Q15 12 32 12 Q49 12 49 30Z" fill="#e85d75"/><rect x="14" y="26" width="36" height="6" rx="3" fill="#fff3e8"/><circle cx="32" cy="10" r="4" fill="#fff3e8"/>`,
  // 5 DJ: fones de ouvido
  () => `<rect width="64" height="64" fill="#1f2340"/>${corpo('#8a3fd1')}${rosto(PELE[1])}
    <path d="M17 22 Q20 12 32 12 Q44 12 47 22" fill="#2a1f14"/><path d="M13 36 Q13 14 32 14 Q51 14 51 36" stroke="#222" stroke-width="3.5" fill="none"/>
    <rect x="9" y="31" width="8" height="12" rx="3" fill="#ff4fa3"/><rect x="47" y="31" width="8" height="12" rx="3" fill="#ff4fa3"/>`,
  // 6 moicano com óculos escuros
  () => `<rect width="64" height="64" fill="#d9822b"/>${corpo('#222')}${rosto(PELE[0])}
    <path d="M27 21 L29 6 L32 18 L35 5 L37 21Z" fill="#2fd47a"/><rect x="20" y="31" width="10" height="6" rx="2" fill="#111"/><rect x="34" y="31" width="10" height="6" rx="2" fill="#111"/><rect x="29" y="33" width="6" height="1.6" fill="#111"/>`,
  // 7 majestade: coroa
  () => `<rect width="64" height="64" fill="#5a1f2a"/>${corpo('#7a2bd1')}${rosto(PELE[2])}
    <path d="M18 24 L18 12 L24 18 L32 9 L40 18 L46 12 L46 24Z" fill="#f2c94c" stroke="#b8892e" stroke-width="1"/><circle cx="32" cy="17" r="2" fill="#e8314f"/><circle cx="24" cy="21" r="1.5" fill="#3fb4e8"/><circle cx="40" cy="21" r="1.5" fill="#3fb4e8"/>`,
  // 8 coque com flor
  () => `<rect width="64" height="64" fill="#2b8a7a"/>${corpo('#f2c94c')}
    <circle cx="32" cy="14" r="7" fill="#5a3520"/><path d="M14 34 Q14 17 32 17 Q50 17 50 34 Q46 24 32 23 Q18 24 14 34Z" fill="#5a3520"/>${rosto(PELE[3])}
    ${[0, 72, 144, 216, 288].map((a) => `<circle cx="${45 + Math.cos(a * Math.PI / 180) * 3}" cy="${21 + Math.sin(a * Math.PI / 180) * 3}" r="2.4" fill="#ff7fb0"/>`).join('')}<circle cx="45" cy="21" r="1.6" fill="#ffd24a"/>`,
  // 9 robô
  () => `<rect width="64" height="64" fill="#2a3540"/>${corpo('#7f8c99')}
    <rect x="15" y="20" width="34" height="30" rx="7" fill="#b9c4cf"/><rect x="19" y="27" width="26" height="12" rx="5" fill="#0f1a24"/>
    <circle cx="26" cy="33" r="3" fill="#47e0ff"/><circle cx="38" cy="33" r="3" fill="#47e0ff"/><rect x="25" y="43" width="14" height="2.5" rx="1" fill="#6b7680"/>
    <line x1="32" y1="20" x2="32" y2="12" stroke="#6b7680" stroke-width="2"/><circle cx="32" cy="11" r="3" fill="#ff5a4a"/><rect x="11" y="30" width="4" height="9" rx="2" fill="#6b7680"/><rect x="49" y="30" width="4" height="9" rx="2" fill="#6b7680"/>`,
];
export function avatarSvg(i) {
  const d = Number.isInteger(i) && DESENHOS[i]
    ? DESENHOS[i]()
    : `<rect width="64" height="64" fill="#24313a"/><circle cx="32" cy="26" r="12" fill="#5d6f7a"/><path d="M10 64 Q12 42 32 42 Q52 42 54 64Z" fill="#5d6f7a"/>`;
  return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" class="avatar-svg"><defs><clipPath id="cr${i ?? 'x'}"><circle cx="32" cy="32" r="32"/></clipPath></defs><g clip-path="url(#cr${i ?? 'x'})">${d}</g></svg>`;
}
