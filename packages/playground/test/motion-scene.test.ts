import { recording } from "../src/world/motion-player";
import { expect, test } from "bun:test";
import { SCRIPTS, saveTake, synthesize } from "@canvas-ir/motion";
import fixture from "../fixtures/motion-scene.world" with { type: "text" };
import {
  loadTakeFile,
  motionSceneSource,
  readMotionScene,
  takeFile,
} from "../src/motion/scene-file";
import type { MotionScene } from "../src/motion/scene-file";

const [wave] = SCRIPTS;

if (!wave) {
  throw new Error("Expected a scripted take");
}

const text = saveTake(synthesize(wave, { fps: 10 }).take);

const take = await takeFile("wave.json", text);

const scene: MotionScene = {
  figure: "robot",
  height: 1.62,
  motion: { start: 0, rate: 1, loop: true, take },
  face: { from: "motion" },
};

async function refusal(loading: Promise<string>): Promise<string> {
  try {
    await loading;
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

test("a scene is a character with its model, its take by name and digest, and its face", () => {
  const source = motionSceneSource(scene);
  expect(source).toContain('<resource id="model" uri="robot.glb" type="model/gltf-binary"');
  expect(source).toContain(`uri="wave.json" type="application/json" digest="${take.digest}"`);
  expect(readMotionScene(source)).toEqual(scene);
  expect(fixture.trim()).toBe(source);
});

test("a scene without a take or face opens without them", () => {
  const plain: MotionScene = { figure: "mannequin" };
  expect(readMotionScene(motionSceneSource(plain))).toEqual(plain);
});

test("the take is read from the chosen files and must match its digest", async () => {
  const files = [new File([text], "wave.json"), new File(["{}"], "other.json")];
  expect(await loadTakeFile(take, files)).toBe(text);
  expect(await refusal(loadTakeFile(take, [new File([`${text} `], "wave.json")]))).toBe(
    "wave.json is not the take this scene was saved with",
  );
  expect(await refusal(loadTakeFile(take, []))).toBe("Choose wave.json together with the scene");
});

test("a character this page does not have is refused", () => {
  expect(() =>
    readMotionScene(motionSceneSource(scene).replace('uri="robot.glb"', 'uri="dragon.glb"')),
  ).toThrow("This page has no character dragon.glb");
});

test("a partner keeps a separate rig, offset, clock and digest across reopens", async () => {
  const other = saveTake(synthesize(wave, { fps: 15 }).take);
  const second = await takeFile("partner-wave.json", other);
  const pair: MotionScene = {
    ...scene,
    partner: {
      figure: "mannequin",
      position: { x: 1.3, y: 0, z: -0.5 },
      motion: { start: 0.5, rate: 0.75, loop: false, take: second },
    },
  };
  const source = motionSceneSource(pair);
  const reopened = readMotionScene(source);
  expect(reopened).toEqual(pair);
  expect(motionSceneSource(reopened)).toBe(source);
  expect(source).toContain('id="partner/character"');
  const files = [new File([other], second.uri), new File([text], take.uri)];
  expect(await loadTakeFile(second, files)).toBe(other);
  expect(await loadTakeFile(take, files)).toBe(text);
  expect(await refusal(loadTakeFile(second, [new File([text], second.uri)]))).toContain(
    "not the take",
  );
  expect(() =>
    motionSceneSource({
      ...scene,
      partner: {
        figure: "robot",
        position: { x: 1, y: 0, z: 0 },
        motion: { start: 0, rate: 1, loop: false, take },
      },
    }),
  ).toThrow("distinct file names");
});

test("the motion timeline samples a four-second wave in seconds", () => {
  const take = recording("Wave");
  expect(take.length).toBe(4);
  const wrist = (time: number) => take.pose(time)?.body.joints.rightWrist.p.x ?? NaN;
  expect(Math.abs(wrist(0.15) - wrist(0.5))).toBeGreaterThan(0.1);
  expect(wrist(4)).toBeFinite();
});
