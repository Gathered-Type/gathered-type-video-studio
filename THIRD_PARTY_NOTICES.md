# Third-party material

Gladframe source is licensed under [AGPL-3.0-only](LICENSE). This does not replace the licenses or terms for
third-party dependencies, reference material, fonts, source articles or generated assets.

- **GSAP** and **Puppeteer Core** are installed through npm. Their package licenses are included in `node_modules`;
  exact versions and license metadata are recorded in `package-lock.json`.
- **NumPy** is installed through `requirements.txt` with its own package license.
- **Technique reference frame sheets** under `knowledge/references/frames/` are attributed study material.
  Source links and limits are documented in [the reference catalog](knowledge/references/README.md) and each card.
  These assets are not production assets to reuse in exported videos.
- **Bundled sound effects** under `library/sfx/` have provenance in [index.json](library/sfx/index.json).
  See also [the sound library guide](library/sfx/README.md) for the legacy ElevenLabs-generated MP3s.
  Check the originating provider's terms before redistributing them or using them in an export.
- **Fonts and local sound libraries** are excluded from version control by default because their licenses vary.
  Follow the original license when adding or sharing them.
- **Articles, images, music and generated sound effects** in local projects remain subject to source licenses
  and provider terms. Confirm that you may adapt and publish the content you use.

The welcome demo contains original sample text, the Gladframe mark and Noto Sans from
[Google Fonts](https://github.com/google/fonts/tree/main/ofl/notosans), licensed under the
[bundled SIL Open Font License](videos/welcome/OFL.txt). It bundles no article extracts,
photography or generated audio.
