import type { Params } from '../../sim/index.ts';
import { PartView } from '../view.ts';
import type { ViewContext } from '../view.ts';
import { BahnView } from './bahn.ts';
import { KlappbrueckeView } from './klappbruecke.ts';
import { KorbView } from './korb.ts';
import { PodestView } from './podest.ts';
import { DominoView } from './domino.ts';
import { BoxhandschuhView } from './boxhandschuh.ts';
import { DrehspiegelView } from './drehspiegel.ts';
import { DruckplatteView } from './druckplatte.ts';
import { FlaschenzugView } from './flaschenzug.ts';
import { FoerderbandView } from './foerderband.ts';
import { FotozelleView } from './fotozelle.ts';
import { GlockeView } from './glocke.ts';
import { GrammophonView } from './grammophon.ts';
import { AufziehautoView } from './aufziehauto.ts';
import { BlasebalgView } from './blasebalg.ts';
import { KuckucksuhrView } from './kuckucksuhr.ts';
import { KatapultView } from './katapult.ts';
import { HaengegewichtView } from './haengegewicht.ts';
import { HoerrohrView } from './hoerrohr.ts';
import { LampeView } from './lampe.ts';
import { LaserView } from './laser.ts';
import { MagnetView } from './magnet.ts';
import { PaternosterView } from './paternoster.ts';
import { PendelhammerView } from './pendelhammer.ts';
import { SchalterView } from './schalter.ts';
import { SchereView } from './schere.ts';
import { RelaisView } from './relais.ts';
import { RoboterView } from './roboter.ts';
import { StromView } from './strom.ts';
import { ToasterView } from './toaster.ts';
import { TrampolinView } from './trampolin.ts';
import { VentilatorView } from './ventilator.ts';
import { WeckerView } from './wecker.ts';
import { BallonView } from './ballon.ts';
import { BlumeView } from './blume.ts';
import { EisblockView } from './eisblock.ts';
import { GiesskanneView } from './giesskanne.ts';
import { KanoneView } from './kanone.ts';
import { KerzeView } from './kerze.ts';
import { KnallfroschView } from './knallfrosch.ts';
import { RaketeView } from './rakete.ts';
import { SpiegelView } from './spiegel.ts';
import { StreichholzView } from './streichholz.ts';
import { ZuendschnurView } from './zuendschnur.ts';

export type PartViewClass = new (ctx: ViewContext, partId: string, params: Params) => PartView;

/** Custom views by part id; parts without an entry use the generic PartView. One line per part. */
const VIEWS: Record<string, PartViewClass> = {
  // -- Bahn & Kugeln
  rampe: BahnView,
  schiene: BahnView,
  kurve: BahnView,
  weiche: BahnView,
  klappbruecke: KlappbrueckeView,
  looping: BahnView,
  rohr: BahnView,
  trichter: BahnView,
  bande: BahnView,
  podest: PodestView,
  korb: KorbView,
  // -- Kettenmechanik
  domino: DominoView,
  dominoreihe: DominoView,
  dominokurve: DominoView,
  glocke: GlockeView,
  haengegewicht: HaengegewichtView,
  pendelhammer: PendelhammerView,
  flaschenzug: FlaschenzugView,
  boxhandschuh: BoxhandschuhView,
  trampolin: TrampolinView,
  schere: SchereView,
  katapult: KatapultView,
  aufziehauto: AufziehautoView,
  blasebalg: BlasebalgView,
  kuckucksuhr: KuckucksuhrView,
  // -- Strom & Licht
  schalter: SchalterView,
  druckplatte: DruckplatteView,
  ventilator: VentilatorView,
  magnet: MagnetView,
  foerderband: FoerderbandView,
  toaster: ToasterView,
  wecker: WeckerView,
  lampe: LampeView,
  laser: LaserView,
  spiegel: SpiegelView,
  drehspiegel: DrehspiegelView,
  fotozelle: FotozelleView,
  hoerrohr: HoerrohrView,
  paternoster: PaternosterView,
  relais: RelaisView,
  roboter: RoboterView,
  grammophon: GrammophonView,
  // -- Feuer & Luft
  ballon: BallonView,
  blume: BlumeView,
  eisblock: EisblockView,
  giesskanne: GiesskanneView,
  kanone: KanoneView,
  kerze: KerzeView,
  knallfrosch: KnallfroschView,
  rakete: RaketeView,
  streichholz: StreichholzView,
  zuendschnur: ZuendschnurView,
  zuendschnurkurve: ZuendschnurView,
};

export const createView = (ctx: ViewContext, partId: string, params: Params): PartView =>
  new (VIEWS[partId] ?? PartView)(ctx, partId, params);
