# No Nonsense Cal

A calorie counter for iPhone. Free: no ads, no subscription, no account. The log stays on the phone.

This branch is a project of its own. It shares the repository with the Sixteen Eleven Bible app only to use the same build account; nothing here belongs to that app, and nothing here is merged into `main`.

- `src/`: the app (plain JavaScript, no framework)
- `plugins/native/`: the iPhone parts, in Swift
- `tools/`: build scripts
- `tests/`, `fixtures/`: tests and their images (all computer-made)
- `store/`: App Store text and pictures

Signed builds start only from a push to a branch named `nnc-release-v1.0.0` (or ending `-check`, `-team`, `-listing`); see `.github/workflows/nnc-release.yml`.
