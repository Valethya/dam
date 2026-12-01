import { spawnSync } from 'node:child_process';
import { existsSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import ffmpegPath from 'ffmpeg-static';

if (!ffmpegPath) throw new Error('ffmpeg-static no entregó un binario compatible.');

const jobs = [
  ['public/videos/DRONLOGT1.mov', 'public/videos/DRONLOGT1-web.mp4', '1620:1080', '1900k'],
  ['public/videos/barberhaus.mp4', 'public/videos/barberhaus-web.mp4', '1620:1080', '2220k'],
  ['public/videos/matrimonioam.mov', 'public/videos/matrimonioam-web.mp4', '1620:1080', '2530k'],
  ['public/videos/matrimoniopm.mov', 'public/videos/matrimoniopm-web.mp4', '1080:720', '3020k'],
  ['public/videos/nikkei.mov', 'public/videos/nikkei-web.mp4', '1280:720', '1960k'],
  ['public/videos/ornamental.mov', 'public/videos/ornamental-web.mp4', '1920:1080', '2240k'],
  ['public/videos/petra.mov', 'public/videos/petra-web.mp4', '1920:1080', '2235k'],
  ['public/videos/pulpo.mp4', 'public/videos/pulpo-web.mp4', '1280:720', '2605k'],
];

const runFfmpeg = (args, label) => {
  const result = spawnSync(ffmpegPath, args, { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`ffmpeg falló para ${label}`);
};

for (const [inputRel, outputRel, scale, bitrate] of jobs) {
  const input = resolve(inputRel);
  const output = resolve(outputRel);

  if (!existsSync(input)) throw new Error(`Video de origen inexistente: ${inputRel}`);
  rmSync(output, { force: true });

  const result = spawnSync(ffmpegPath, [
    '-v', 'info', '-i', input, '-t', '6', '-an',
    '-vf', 'fps=5,scale=160:-2,showinfo',
    '-f', 'null', '-',
  ], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0) throw new Error('Poster scan failed: ' + outputRel);
  const frames = [...result.stderr.matchAll(/pts_time:([\d.]+).*?mean:\[\s*([\d.]+)[^\]]*\].*?stdev:\[\s*([\d.]+)/g)]
    .map(m => ({ time: Number(m[1]), light: Math.max(0, Number(m[2]) - 16), contrast: Number(m[3]) }))
    .map(f => ({ ...f, score: f.light + f.contrast }));
  if (!frames.length) throw new Error('No poster samples: ' + outputRel);
  const ranked = [...frames].sort((a, b) => b.score - a.score);
  const reference = ranked[Math.floor((ranked.length - 1) * 0.2)].score;
  const chosen = frames.find((f, i) => f.score >= reference * 0.85 &&
    f.light >= 18 && f.contrast >= 10 &&
    frames[i + 1]?.score >= reference * 0.8) ?? ranked[0];
  const time = chosen.time;
  console.log(`[video] recorte ${outputRel} @ ${time}s`);
  console.log(`[video] optimizando ${inputRel}`);
  runFfmpeg([
    '-y',
    '-ss', String(time), '-i', input,
    '-map', '0:v:0',
    '-vf', `scale=${scale}:flags=lanczos`,
    '-c:v', 'libx264',
    '-preset', 'medium',
    '-b:v', bitrate,
    '-maxrate', bitrate,
    '-bufsize', `${Math.round(Number.parseInt(bitrate, 10) * 2)}k`,
    '-pix_fmt', 'yuv420p',
    '-an',
    '-movflags', '+faststart',
    output,
  ], inputRel);

  const poster = resolve(outputRel.replace(/-web\.mp4$/, '-first-frame.webp'));
  runFfmpeg([
    '-y', '-i', output, '-map', '0:v:0',
    '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1', poster,
  ], poster);
  rmSync(input, { force: true });
  console.log(`[video] listo ${outputRel} ${(statSync(output).size / 1024 / 1024).toFixed(2)} MB`);
}

 // Preserve the original H.264 video stream for the BTS versions.
for (const [input, output] of [
  ['public/videos/ornamentaldesk.mov', 'public/videos/ornamental-bts-desk.mp4'],
  ['public/videos/ornametalmovil.mov', 'public/videos/ornamental-bts-movil.mp4'],
]) {
  runFfmpeg(['-y', '-i', input, '-map', '0:v:0', '-c:v', 'copy', '-an', '-movflags', '+faststart', output], input);
  runFfmpeg(['-y', '-i', output, '-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1', output.replace(/\.mp4$/, '.webp')], output);
}
