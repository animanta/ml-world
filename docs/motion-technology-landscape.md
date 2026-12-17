# Motion capture licensing survey

Checked 2026-11-24 for commercial testing, benchmarks, training and production.
This preliminary review is for planning only. Seek legal advice for licensing decisions.
Before shipping, verify versions, assets, dependencies, input video rights, recording
consent, dataset rights and applicable agreements.

## Live tracking

The `@canvas-ir/motion` live tracking baseline uses [MediaPipe Pose and Hands](https://github.com/google-ai-edge/mediapipe) with World’s
independent [solver and retargeting](motion.md) and [multi-camera geometry](rooms.md#depth-from-two-cameras).
The code and [BlazePose GHUM tracker](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf)
are Apache-2.0. GHUM-derived training data does not require running a generative body model.
Check individual hand and model bundles. Labels from authorized footage are estimates.

## Animation and synthetic samples

- [Blender scripting](https://docs.blender.org/api/current/) can generate clips from owned
  or licensed rigs, actions, meshes and textures. Blender's GPL does not automatically
  cover renders. Ship exported assets to browser and mobile clients.
- [MotionBricks](https://github.com/NVlabs/motionbricks) uses Apache-2.0 code.
  The [NVIDIA Open Model Agreement](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-agreement/)
  permits commercial SOMA/G1 weights and ONNX use without claiming outputs.
  Supply licensed poses and rigs. [Bundled Bones BVH/CSV samples](https://github.com/NVlabs/motionbricks/blob/main/README.md)
  are evaluation-only. Assess GPU requirements for offline, server or NVIDIA runtime use.
- [Epic's 2026-10-30 change](https://www.unrealengine.com/ue-devs-can-now-choose-to-train-ai-models-on-their-projects)
  permits AI training and testing with MetaHuman characters, curves and Animator outputs
  under the updated EULA. Accept it and check Fab/NoAI restrictions, seats, royalties
  and distribution terms. Use Windows/Unreal for authoring and export. The closed plugin
  has no independent browser/mobile SDK.

## Offline capture and restrictions

Clear model, weight, dataset and body rights separately before commercial use.

- [SMPL](https://smpl.is.tue.mpg.de/modellicense.html), SMPL+H (SMPL-H) and
  [SMPL-X](https://smpl-x.is.tue.mpg.de/modellicense.html) research licenses exclude
  commercial artifacts and training. Obtain [Meshcapade](https://github.com/Meshcapade/wiki/blob/main/wiki/SMPL.md)
  or Max Planck rights for model binaries, fitting, shape blendshapes and synthetic generation.
- [SMPL-Body](https://smpl.is.tue.mpg.de/bodylicense.html) and [SMPL-X Body](https://smpl-x.is.tue.mpg.de/bodylicense.html)
  allow commercial use and redistribution with CC BY 4.0 attribution for body meshes, skeletons,
  animations and pose/dynamic blendshapes. Generation tools, shape models and dataset
  provenance require separate clearance.
- [toyxyz RGB MoCap](https://github.com/toyxyz/toyxyz_RGBMocap/blob/main/LICENSE)
  offers MIT contact correction, retargeting and export code. Audit integrated estimators,
  weights and body models before reuse.

Keep the following as research references without separate written permission.
Retargeting, changing UI or converting to FBX cannot clear restricted outputs for training.

- [FlowHMR](https://huggingface.co/fafsaf1/flowhmr-0.46B) has noncommercial weights despite Apache-2.0 code.
- [ExMR](https://github.com/twehrbein/ExMR/blob/main/LICENSE) and [GVHMR](https://github.com/zju3dv/GVHMR) carry nonprofit or research restrictions.
- [FAB](https://github.com/noahcao/FAB/blob/main/WEIGHTS_LICENSE) uses restricted data and SMPL. All released weights are noncommercial.
- [MAMMA](https://github.com/cuevhv/mamma/blob/main/LICENSE) prohibits commercial artifacts and training commercial algorithms.
