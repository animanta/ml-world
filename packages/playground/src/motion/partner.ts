// A second recording shares the lead's clock, with its own rig and stage offset.
import type { Scene } from "@babylonjs/core/scene";
import { add, duration, frameIndexAt, loadTake, solvePeople, solveTake } from "@canvas-ir/motion";
import type { Body, Take, Vec3 } from "@canvas-ir/motion";
import { Character, ROBOT, mannequinSpec } from "./character";
import { meanRoot } from "./framing";
import type { Partner } from "./scene-file";

export interface Recording {
  readonly partner: Partner;
  readonly text: string;
}

function solve(take: Take, { height, motion }: Partner): Body[] {
  if (motion.person === undefined) {
    return solveTake(take, height ? { height } : {});
  }
  const bodies = solvePeople(take).get(motion.person);
  if (!bodies) {
    throw new Error("The selected performer is missing from the partner take");
  }
  return bodies;
}

export class PartnerView {
  private current: { recording: Recording; figure: Character; take: Take; bodies: Body[] } | null =
    null;

  private generation = 0;

  changed?: (recording: Recording | undefined) => void;

  place(x: number): void {
    if (this.current) {
      const { partner, text } = this.current.recording;
      this.current.recording = {
        text,
        partner: { ...partner, position: { ...partner.position, x } },
      };
    }
  }

  constructor(
    private readonly scene: Scene,
    private readonly mannequinUrl: string,
  ) {}

  get recording(): Recording | undefined {
    return this.current?.recording;
  }

  get length(): number {
    if (!this.current) {
      return 0;
    }
    const { take, recording } = this.current;
    const { start, rate } = recording.partner.motion;
    return (duration(take) - start * 1000) / rate;
  }

  clear(): void {
    this.generation++;
    this.current?.figure.dispose();
    this.current = null;
    this.changed?.(undefined);
  }

  async replace(recording: Recording): Promise<void> {
    const generation = ++this.generation;
    const { partner, text } = recording;
    const take = loadTake(text);
    const bodies = solve(take, partner);
    if (!meanRoot(bodies) || duration(take) <= partner.motion.start * 1000) {
      throw new Error("Choose a partner recording with visible movement");
    }
    const spec = partner.figure === "robot" ? ROBOT : mannequinSpec(this.mannequinUrl);
    const figure = await Character.load(this.scene, spec);
    figure.setEnabled(false);
    if (generation !== this.generation) {
      figure.dispose();
      throw new Error("The scene changed while the partner was loading");
    }
    this.current?.figure.dispose();
    this.current = { recording, figure, take, bodies };
    this.changed?.(recording);
  }

  where(): Vec3[] {
    if (!this.current) {
      return [];
    }
    const root = meanRoot(this.current.bodies);
    return root ? [add(root, this.current.recording.partner.position)] : [];
  }

  show(time: number): void {
    if (!this.current) {
      return;
    }
    const { figure, take, bodies, recording } = this.current;
    const { position, motion } = recording.partner;
    const elapsed = motion.loop ? time % this.length : Math.min(time, this.length);
    const index = frameIndexAt(take, motion.start * 1000 + elapsed * motion.rate);
    const body = bodies[index];
    figure.show(body?.root ? body : null, body?.root ? add(body.root, position) : position);
  }
}
