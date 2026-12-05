# LLH Try-On Model Evaluation — December 2026

## Decision

No model is approved for public LLH production yet.

The current best free-first research path is to benchmark a **general image-editing model** against a **garment-specific try-on pipeline** using consented LLH jacket photos. Do not treat image editing as exact garment transfer. A generated image can change leather grain, stitching, zips, pockets, collar shape, colour or hardware. Until measured, label any such output as an AI visualisation and never as a fit or product-accuracy guarantee.

The final choice depends on local GPU detection and a real quality benchmark. No weights are downloaded by this document, and no paid service is started.

## Candidate A — FLUX.2 [klein] 4B

- Official model card identifies Apache-2.0 licensing and commercial use.
- The model supports image editing and multi-reference inputs.
- The model card states approximately 13 GB VRAM.
- It is a general image generation/editing model, not a dedicated virtual try-on model.
- LLH must test whether it preserves the exact jacket design and material details. A good-looking result is not proof of garment fidelity.

Official source: https://huggingface.co/black-forest-labs/FLUX.2-klein-4B

## Candidate B — Qwen-Image-Edit-2511

- Official Hugging Face model card identifies Apache-2.0 licensing.
- It supports image-to-image editing and multiple reference images.
- The model card lists a 20B parameter BF16 model. Actual VRAM needs depend on quantisation, resolution, runtime and offload settings; do not assume a laptop can run it.
- It is a general image-editing model, not a dedicated virtual try-on model.
- LLH must test garment identity, face preservation, body/pose stability and repeatability before considering it.

Official source: https://huggingface.co/Qwen/Qwen-Image-Edit-2511

## Supporting vision components

Google MediaPipe is Apache-2.0. Its pose/landmark and segmentation tools may help with person framing, pose checks and approximate masks. A broad person/clothes segmentation mask is not automatically a jacket-specific mask. The shoulder, sleeves, arms, collar and open-front regions need explicit tests on LLH jacket photos.

Official source: https://github.com/google-ai-edge/mediapipe

## External project reviewed: Satya141/ai-trial-room

Repository reviewed: https://github.com/Satya141/ai-trial-room

Useful architecture ideas to evaluate independently:
- licence-aware backend registry and explicit model gates;
- MediaPipe-based pose and parsing as an alternative to a research-only parser;
- temporary image processing, EXIF removal and no image logging;
- explicit consent enforcement in both UI and processing function;
- output quality checks and model capability limitations;
- model loading only on first inference and memory-aware backend unloading.

**Important reuse restriction:** the repository's own LICENSE is proprietary. It permits viewing/evaluation only and prohibits copying, modification, derivative works and commercial use without written permission. LLH must not copy its source code, tests, prompts, or implementation. Only independently developed ideas may be considered. Third-party model and library licences remain separate.

Its README also states that it has not yet been run on a GPU and that its try-on image quality is not validated. Treat its reported timings and quality expectations as author claims, not LLH benchmarks.

## Rejected or blocked paths

- IDM-VTON, CatVTON and OOTDiffusion: do not use for commercial LLH traffic under their non-commercial model licences unless separate written commercial rights are obtained.
- Stock FASHN Human Parser / SegFormer dependency: remains blocked for commercial LLH use pending a commercially permitted parser replacement or written licence.
- Leffa: keep as research-only until dataset and every supporting checkpoint's rights are confirmed.
- Any model with an absent, unclear or non-commercial weight/dataset/dependency licence: do not ship.

## Required LLH benchmark

Use only test-person photos with explicit permission and actual LLH jacket catalogue photos. Keep originals local and delete test assets after review.

For each candidate, record:
1. GPU model, VRAM, driver, runtime and peak memory.
2. Cold-start time, generation time, failure rate and output resolution.
3. Face and identity preservation.
4. Jacket silhouette, collar, lapels, sleeves, cuffs, seams, pockets, zips and hardware.
5. Leather colour, grain and texture consistency.
6. Background and body/pose stability.
7. Repeatability across different body shapes, skin tones and poses.
8. Visible artefacts, unsafe outputs and whether human review is needed.

A candidate fails the LLH garment-fidelity gate if it invents or removes distinctive product details, changes the jacket style, or changes the colour/material in a way that could mislead a buyer. Do not describe the result as exact product try-on or size/fit prediction.

## Integration rule

Keep the existing LLH API and worker adapter boundary. Add a model only behind a provider implementation with:
- pinned model and dependency versions;
- a written licence inventory for code, weights, datasets and preprocessing models;
- worker authentication and health checks;
- upload consent, image validation, EXIF stripping and bounded file sizes;
- private processing, short retention and verified deletion;
- timeouts, queue limits, cancellation and safe failure states;
- explicit AI-visualisation labels and a human quality review path.

Do not commit model weights, user photos, tokens or private test data to Git.

## Cost and deployment guardrail

No GPU rental, paid inference endpoint, Firebase Blaze upgrade, paid storage or other billable service may be activated without the owner's separate explicit approval after showing the exact service, project, usage assumptions, estimated charges and spending controls.

A free notebook or temporary GPU session may be used for a supervised experiment only if its terms permit the use. It is not a reliable public production host.

## Current status

- Source-code CI passes on the LLH readiness branch.
- No candidate has passed LLH garment-fidelity testing.
- No model has been installed in the worker.
- No real inference has been run.
- No production GPU endpoint exists.
- Studio must remain unavailable/preview until a legal model, suitable hardware, real inference and end-to-end security tests pass.
