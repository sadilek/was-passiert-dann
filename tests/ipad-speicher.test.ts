import { describe, expect, it } from 'vitest';
import { Leser, werte } from '../tools/ipad/ipad-speicher.ts';

const MIB = 2 ** 20;
const schema = '<node><schema name="sysmon-process">' + ['time', 'process', 'recently-died', 'cpu-percent', 'memory-physical-footprint', 'memory-anonymous', 'memory-compressed', 'memory-purgeable']
  .map((m) => `<col><mnemonic>${m}</mnemonic><name>x</name></col>`).join('') + '</schema>';

/** Lines as xctrace 27.1 writes them: every value once, afterwards only its number. */
const lines = [
  '<?xml version="1.0"?>', schema,
  `<row><start-time id="1" fmt="00:01.000">1000000000</start-time><process id="2" fmt="Tagebuch (77)"><pid id="3" fmt="77">77</pid><device-session id="4" fmt="TODO">TODO</device-session></process><boolean id="50" fmt="No">0</boolean><sentinel/><size-in-bytes id="5" fmt="100,00 MiB">${100 * MIB}</size-in-bytes><size-in-bytes id="6" fmt="0 Bytes">0</size-in-bytes><size-in-bytes ref="6"/><size-in-bytes ref="6"/></row>`,
  '<row><start-time ref="1"/><process id="7" fmt="com.apple.WebKit.GPU (90)"><pid id="8" fmt="90">90</pid><device-session ref="4"/></process><boolean ref="50"/><sentinel/><size-in-bytes ref="5"/><size-in-bytes ref="5"/><size-in-bytes ref="6"/><size-in-bytes ref="6"/></row>',
  `<row><start-time id="9" fmt="00:02.000">2000000000</start-time><process ref="7"/><boolean ref="50"/><percent id="200000" fmt="3%">3</percent><size-in-bytes id="200001" fmt="392,00 MiB">${392 * MIB}</size-in-bytes><size-in-bytes ref="5"/><size-in-bytes ref="5"/><size-in-bytes ref="6"/></row>`,
  '<row><start-time ref="9"/><process ref="2"/><boolean ref="50"/><sentinel/><size-in-bytes ref="200001"/><size-in-bytes ref="6"/><size-in-bytes ref="6"/><size-in-bytes ref="6"/></row>',
  '<row><start-time id="200002" fmt="00:03.000">3000000000</start-time><process ref="7"/><boolean id="200003" fmt="Yes">1</boolean><sentinel/><size-in-bytes ref="6"/><size-in-bytes ref="6"/><size-in-bytes ref="6"/><size-in-bytes ref="6"/></row>',
];

describe('Speicher vom iPad', () => {
  const leser = new Leser();
  for (const l of lines) leser.zeile(l);

  it('löst Verweise auf, auch auf Werte fremder Prozesse', () => {
    expect(leser.blicke).toEqual([
      { s: 1, name: 'com.apple.WebKit.GPU', pid: 90, gesamt: 100 * MIB, anonym: 100 * MIB, komprimiert: 0, freigebbar: 0, tot: false },
      { s: 2, name: 'com.apple.WebKit.GPU', pid: 90, gesamt: 392 * MIB, anonym: 100 * MIB, komprimiert: 100 * MIB, freigebbar: 0, tot: false },
      { s: 3, name: 'com.apple.WebKit.GPU', pid: 90, gesamt: 0, anonym: 0, komprimiert: 0, freigebbar: 0, tot: true },
    ]);
  });
  it('behält keine fremden Prozesse', () => {
    const { blicke, processes } = leser as unknown as { blicke: unknown; processes: Map<number, unknown> };
    expect(JSON.stringify([blicke, [...processes]])).not.toMatch(/Tagebuch|77/);
  });
  it('zählt Spitze, Zeit über der Grenze und das Ende', () => {
    const [p] = werte(leser.blicke);
    expect(p).toMatchObject({ spitze: 392, spitzeUm: 2, ueberWarnung: 1, ueberGrenze: 1, ende: 392, tot: 3 });
  });
});
