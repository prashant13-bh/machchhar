import type { GameId } from '../config/profile';
import type { RankGrade } from '../engine/GameRules';

export interface ChallengeData {
  game: GameId;
  levelId: number;
  targetScore: number;
  from: string;
}

export interface StatusCardInput {
  nickname: string;
  avatar: string;
  titleLabel: string;
  city: string;
  gameLabel: string;
  levelLabel: string;
  score: number;
  kills: number;
  accuracy: number;
  rank: RankGrade | 'FAIL';
  isVictory: boolean;
}

export function parseIncomingChallenge(search?: string): ChallengeData | null {
  try {
    const query = search ?? (typeof window !== 'undefined' ? (window.location?.search ?? '') : '');
    if (!query) return null;
    const params = new URLSearchParams(query);
    const raw = params.get('challenge');
    if (!raw) return null;
    const parts = raw.split(':');
    if (parts.length < 4) return null;
    const game: GameId = parts[0] === 'runner' ? 'runner' : 'sleeper';
    const levelId = Math.max(1, Math.min(20, Math.floor(Number(parts[1]) || 1)));
    const targetScore = Math.max(100, Math.min(1_000_000, Math.floor(Number(parts[2]) || 500)));
    const from = (parts.slice(3).join(':').trim() || 'Dost').slice(0, 16);
    return { game, levelId, targetScore, from };
  } catch {
    return null;
  }
}

export function buildChallengeUrl(data: ChallengeData): string {
  const token = `${data.game}:${Math.max(1, data.levelId)}:${Math.max(100, Math.round(data.targetScore))}:${encodeURIComponent(data.from.slice(0, 16))}`;
  if (typeof window !== 'undefined' && window.location?.origin?.startsWith('http')) {
    return `${window.location.origin}/?challenge=${token}`;
  }
  return `https://play.google.com/store/apps/details?id=com.mct.machchhar&challenge=${token}`;
}

export async function generateStatusCardBlob(input: StatusCardInput): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep starry night backdrop
  const grad = ctx.createLinearGradient(0, 0, 0, 960);
  grad.addColorStop(0, '#090e1e');
  grad.addColorStop(0.5, '#141e3b');
  grad.addColorStop(1, '#090d16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 540, 960);

  // Subtle decorative stars
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  for (let i = 0; i < 36; i++) {
    const sx = ((i * 137) % 500) + 20;
    const sy = ((i * 97) % 880) + 20;
    ctx.beginPath();
    ctx.arc(sx, sy, (i % 3) + 1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Brand Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde047';
  ctx.font = '900 22px system-ui, sans-serif';
  ctx.fillText('🦟 MACHCHHAR: RAAT KA DAAKU', 270, 74);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillText(`${input.gameLabel.toUpperCase()} · ${input.levelLabel.toUpperCase()}`, 270, 110);

  // Central Card Container
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.strokeStyle = input.isVictory ? '#fbbf24' : '#fb7185';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(42, 150, 456, 620, 28);
  ctx.fill();
  ctx.stroke();

  // Avatar & Mohalla City Pill
  ctx.font = '72px system-ui, sans-serif';
  ctx.fillText(input.avatar, 270, 245);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 32px system-ui, sans-serif';
  ctx.fillText(input.nickname, 270, 300);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 19px system-ui, sans-serif';
  ctx.fillText(`${input.titleLabel} · 🏙️ ${input.city} Squad`, 270, 336);

  // Big Rank Stamp
  ctx.fillStyle = input.isVictory ? '#fde047' : '#fb7185';
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.fillText(input.isVictory ? `RANK ${input.rank}` : 'AWOKE! 😵', 270, 455);

  // Score + Kills + Accuracy stats
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 44px system-ui, sans-serif';
  ctx.fillText(`${input.score.toLocaleString()} PTS`, 270, 535);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(`🎯 ${input.kills} Blasted   ·   🔥 ${input.accuracy}% Aim`, 270, 585);

  // Funny Desi Meme Line
  const quote = input.isVictory
    ? `"${input.kills} Machchhar ko Chappal se Sula Diya!"`
    : `"Selfie leke bhaag gaye machchhar!"`;
  ctx.fillStyle = '#fef08a';
  ctx.font = 'italic 800 22px system-ui, sans-serif';
  ctx.fillText(quote, 270, 655);

  ctx.fillStyle = '#4ade80';
  ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText('⚔️ BEAT MY SCORE FOR +100 🪙 BONUS!', 270, 725);

  // Footer CTA
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 18px system-ui, sans-serif';
  ctx.fillText('Download & Accept Duel on Google Play', 270, 845);

  return await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
