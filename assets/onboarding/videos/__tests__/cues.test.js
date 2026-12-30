// Every video and its cue file must follow SPEC 8.2 and 8.3.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..');
const IDS = fs.readdirSync(DIR).filter((name) => name.endsWith('.mp4')).map((name) => name.replace('.mp4', ''));
const KINDS = ['tick', 'light', 'medium', 'heavy', 'rigid', 'soft', 'success', 'rumble'];

// Length in ms from the mp4's `mvhd` box.
function readDurationMs(file) {
  const data = fs.readFileSync(file);
  const at = data.indexOf('mvhd') + 4;
  const isLong = data[at] === 1;
  const timescale = data.readUInt32BE(at + (isLong ? 20 : 12));
  const duration = isLong ? Number(data.readBigUInt64BE(at + 24)) : data.readUInt32BE(at + 16);
  return (duration / timescale) * 1000;
}

it('carries one film', () => expect(IDS).toHaveLength(1));

describe.each(IDS)('%s', (id) => {
  const cues = JSON.parse(fs.readFileSync(path.join(DIR, `${id}.cues.json`), 'utf8'));
  const video = path.join(DIR, `${id}.mp4`);

  it('has a poster, and a video of 6 MB or less that is as long as its cues say', () => {
    expect(fs.existsSync(path.join(DIR, `${id}.poster.jpg`))).toBe(true);
    expect(fs.existsSync(path.join(DIR, `${id}.end.jpg`))).toBe(true);
    expect(fs.statSync(video).size).toBeLessThanOrEqual(6 * 1024 * 1024);
    expect(Math.abs(readDurationMs(video) - cues.durationMs)).toBeLessThanOrEqual(50);
  });

  it('has a tail that is as long as its cues say, and starts before the film ends', () => {
    const { startMs, durationMs, volume } = cues.tail;
    expect(Math.abs(readDurationMs(path.join(DIR, `${id}.tail.m4a`)) - durationMs)).toBeLessThanOrEqual(50);
    expect(startMs).toBeLessThan(cues.durationMs);
    expect(cues.handoverMs ?? cues.durationMs).toBeLessThanOrEqual(cues.durationMs);
    expect(cues.handoverMs ?? cues.durationMs).toBeGreaterThan(0);
    expect(volume).toBeGreaterThan(0);
    expect(volume).toBeLessThanOrEqual(1);
  });

  it('has a note for each of the six lines on the login page, in the music that plays there', () => {
    const { startMs, durationMs, accentsMs } = cues.tail;
    expect(accentsMs.length).toBeGreaterThanOrEqual(6);
    expect(accentsMs[0]).toBeGreaterThanOrEqual(cues.handoverMs);
    expect(accentsMs[accentsMs.length - 1]).toBeLessThan(startMs + durationMs);
    expect(accentsMs).toEqual([...accentsMs].sort((a, b) => a - b));
  });

  it('has valid haptics', () => {
    const { haptics } = cues;
    expect(cues.version).toBe(1);
    expect(cues.id).toBe(id);
    expect(haptics.length).toBeLessThanOrEqual(40);
    expect(haptics.filter((cue) => cue.k === 'heavy').length).toBeLessThanOrEqual(8);
    haptics.forEach((cue, i) => {
      expect(Number.isInteger(cue.t)).toBe(true);
      expect(KINDS).toContain(cue.k);
      expect(cue.t).toBeLessThanOrEqual(cues.durationMs);
      if (i) expect(cue.t - haptics[i - 1].t).toBeGreaterThanOrEqual(80);
      if (cue.k === 'rumble') {
        expect(cue.d).toBeGreaterThan(0);
        expect(cue.d).toBeLessThanOrEqual(3000);
        expect(cue.i).toBeGreaterThan(0);
        expect(cue.i).toBeLessThanOrEqual(1);
      }
    });
  });

  it('has captions and an end color', () => {
    expect(cues.captions.length).toBeGreaterThan(0);
    cues.captions.forEach(({ from, to, text }) => {
      expect(to).toBeGreaterThan(from);
      expect(text.trim()).not.toBe('');
    });
    expect(cues.end.background).toMatch(/^#[0-9A-F]{6}$/i);
    expect(['light', 'dark']).toContain(cues.end.text);
  });
});
