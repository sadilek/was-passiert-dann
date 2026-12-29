import liste from 'virtual:vorhanden';

const dateien = new Set(liste);
/** Is there `public/<pfad>` (envs/, film/, icons/, illustrationen/, models/)? Known since the build, so nothing is asked for in vain. */
export const vorhanden = (pfad: string): boolean => dateien.has(pfad);
