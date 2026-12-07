# Local sound-effect files

This is the standard working location for the project's starter SFX library. The directory structure is committed,
but its audio and intermediate build files are intentionally ignored by Git.

- `inbox/`: put original AudioHero WAV downloads here.
- `sounds/`: finished, cue-named effects used by `tools/mixlib.py`.
- `build/`: generated takes and temporary processing files.

From the repository root, run `python3 tools/build_sfx_library.py` to import, process, or rebuild the 35 starter
sounds listed in `../WANTED.md`. You can set `GLADFRAME_SFX_LIBRARY` or pass `--root` to use another location.

Do not commit the sound files. In particular, AudioHero recordings use a single-user licence and must not be
transferred through the repository.
