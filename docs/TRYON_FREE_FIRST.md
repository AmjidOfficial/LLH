# LLH Try-On Studio — free-first delivery plan

## Goal

Keep the customer-facing LLH Try-On Studio free to use, avoid paid third-party inference APIs, and keep the AI engine replaceable. "Free to customers" does not mean GPU inference has zero operating cost.

## What already exists in this repository

- React Studio screen: `apps/web/src/pages/Studio.tsx`
- API endpoints: `/api/tryon/config`, `/api/tryon/jobs`, job status, deletion and signed media
- Consent capture, upload validation, per-IP rate limiting, guest ownership, queueing and expiry cleanup
- Separate FastAPI worker contract: `services/tryon-worker/`
- Worker bearer-token protection, image validation and a model-adapter interface
- The worker deliberately has no model weights and returns an honest unavailable state until a valid model is configured

## Check whether the LLH computer has a suitable GPU

On Windows, open PowerShell in the repository and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\check-llh-gpu.ps1
```

Or run `nvidia-smi` directly. On Linux, run:

```bash
bash scripts/check-llh-gpu.sh
```

The report lists the graphics adapter and, when available, NVIDIA GPU memory. An NVIDIA GPU with around 8 GB VRAM is a starting point for local FASHN VTON testing, not a guarantee. The exact driver, CUDA, model and image size must also be tested. The check script only reads hardware information and does not install anything.

## Free-first operating model

### Development and acceptance testing

1. Use the existing React app, Node API and FastAPI worker locally.
2. Run the web app and API on a developer machine.
3. Run the worker locally only if a compatible GPU is available.
4. Use a small, approved set of LLH garment photos and test-person photos with explicit permission.
5. Keep all test images local and delete them after each test.
6. Do not use free notebook sessions as a public production API. They can disconnect, sleep, throttle or change availability.

### Customer experience

- The customer app/PWA remains free.
- No customer API key is required.
- The LLH API owns authentication, consent, rate limits, queue state and retention.
- The model worker stays private and is called only by the LLH API. Inference fails closed unless a long random shared token is set on both services.
- A generated image must be labelled as an AI visualisation, not a fit guarantee.
- The customer can delete their job and photo. Automatic expiry remains enabled.

### Inference options

**Preferred no-hosting-cost option:** run the worker on an LLH-owned computer with a compatible NVIDIA GPU, only while the Studio is in use. This avoids a GPU hosting bill but requires suitable hardware, reliable internet, power and a secure always-on setup.

**If no suitable GPU exists:** keep the public Studio in an honest preview/unavailable state while development continues. Do not connect an untrusted free notebook or claim real try-on is working. A reliable public GPU service will require a separately approved budget.

## Model and licence gate

FASHN VTON v1.5's main repository and weights identify Apache-2.0 licensing and support upper-body garments such as jackets. However, its pipeline imports and uses FASHN Human Parser for both person and garment segmentation. The parser README says it inherits the NVIDIA SegFormer source-code licence; NVIDIA's official SegFormer licence restricts use of the work and derivatives to non-commercial research or evaluation. That makes the published parser a blocker for commercial LLH use unless NVIDIA grants the required commercial rights or the parser is replaced with a legally compatible implementation. Do not set MODEL_LICENSE_CONFIRMED=true or enable commercial LLH traffic with the stock parser. The VTON model may still be evaluated in a non-commercial lab test, but that is not production approval.

### Alternative candidate for further review: Leffa

Leffa's source code and Hugging Face model card identify an MIT licence. Its official demo says its try-on checkpoints were trained on VITON-HD and DressCode academic datasets and uses supporting parsing, pose and DensePose models. The MIT code/model card alone does not settle the rights for those training datasets and every supporting checkpoint. Keep Leffa as a research candidate only until dataset and dependency rights are checked for commercial deployment. It also has a larger model stack than the small worker image currently in this repository.

References:
- https://github.com/fashn-AI/fashn-vton-1.5
- https://huggingface.co/fashn-ai/fashn-vton-1.5
- https://github.com/fashn-AI/fashn-human-parser
- https://github.com/NVlabs/SegFormer/blob/master/LICENSE
- https://github.com/franciszzj/Leffa
- https://huggingface.co/franciszzj/Leffa

## What "complete" means before public launch

- A commercially permitted model and every dependency are documented.
- The model is installed and pinned; weights are not committed to Git.
- Worker tests, API tests, TypeScript checks and production builds pass.
- A real GPU inference test succeeds using real LLH jacket photographs.
- Queue concurrency, timeout, retry, cancellation and failure states are tested.
- Photo retention and deletion are verified end to end.
- The worker is private, authenticated and rate-limited through the API.
- Product photos are real garment photographs, not catalogue illustrations.
- Public copy explains that generated visuals do not prove fit, size or exact material appearance.
- Production hosting and any billing are approved by the owner before activation.

## Cost and approval rule

No paid GPU, Firebase billing upgrade, paid model API, paid storage or other paid service may be activated without a separate written approval that shows the exact project/service, expected charges, usage assumptions and safeguards. Free-tier quotas and notebook availability are not guaranteed and must not be treated as production capacity.

## Current status

The app/API/worker integration is a foundation, not a completed production try-on service. The missing items are a commercially cleared model, compatible inference hardware, real end-to-end GPU testing and a production deployment decision. Do not mark the Studio production-ready until those checks pass.
