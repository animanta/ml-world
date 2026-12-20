import type { WorldSnapshot } from "@canvas-ir/world-document";
import { courseOf } from "../game-course";
import type { Course, Feature } from "../game-course";

export function isCourse(world: WorldSnapshot) {
  return world.profile === "canvas-ir.course@1" && world.space === "2d";
}

function valid(feature: Feature) {
  if (feature.shape === "bump") {
    return Number.isFinite(feature.at) && feature.width > 0;
  }
  return feature.from < feature.to;
}

// Terrain and water are sampled in fixed pixel steps. Bound the work before drawing shared data.
function playable(course: Course) {
  if (
    !course.checkpoints.length ||
    !(course.end > 300 && course.end <= 100000) ||
    !course.features.every(valid)
  ) {
    return false;
  }
  return validLakes(course);
}

function validLakes(course: Course) {
  let edge = -800;
  for (const lake of course.lakes) {
    if (!(edge < lake.from && lake.from < lake.to && lake.to < course.end)) {
      return false;
    }
    edge = lake.to;
  }
  return true;
}

export function rideCourse(world: WorldSnapshot) {
  if (!isCourse(world)) {
    return undefined;
  }
  try {
    const course = courseOf(world);
    return playable(course) ? course : undefined;
  } catch {
    return undefined;
  }
}
