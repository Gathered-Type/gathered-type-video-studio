import { launch, envFile } from './setup/runner.mjs'
launch({
  id: 'gladframe',
  ports: { web: 3351 },
  tools: ['npm', 'python3'],
  editable: true,
  configure() {
    envFile('.env', {}, '.env.example')
  },
  async install(run) {
    await run('Installing editor', ['npm', 'ci', '--no-audit', '--no-fund'])
    await run('Installing local audio tools', ['npm', 'run', 'setup'])
  },
  start: ({ run, ports }) =>
    run('Starting Gladframe', ['node', 'editor/server.mjs', String(ports.web)], { service: true }),
  checks: ({ web }) => [['Editor', web, '/']],
  next: 'Open the silent welcome demo. Run npm run doctor before rendering. Provider checks can remain incomplete while exploring without keys.',
})
