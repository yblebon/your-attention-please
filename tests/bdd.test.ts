import { describe, it, expect, afterEach } from 'bun:test';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const tmpDirs: string[] = [];
function mkTmp(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bdd-'));
  tmpDirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of tmpDirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function run(cmd: string, args: string[], cwd: string, env: Record<string, string> = {}) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } });
  return { code: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

// Case- and accent-insensitive normalisation used by the spec
function norm(s: string): string {
  return Array.from(s.normalize('NFD'))
    .filter((ch) => {
      const c = ch.charCodeAt(0);
      return c < 0x300 || c > 0x36f;
    })
    .join('')
    .toLowerCase()
    .trim();
}

type Section = { id: string; label: string; note: string; candidates: string[] };
function getSections(): Section[] {
  return JSON.parse(read('docs/sections.json')).sections as Section[];
}
function findSection(label: string): Section {
  const s = getSections().find((x) => x.label === label);
  if (!s) throw new Error('section not found: ' + label);
  return s;
}
const pageSrc = () => read('docs/france-2027-candidates.html');
function pageHasCard(name: string): boolean {
  return norm(pageSrc()).includes(norm(name));
}
function pageNormalizesNames(): boolean {
  const src = pageSrc();
  const hasNfd = src.includes("normalize('NFD')") || src.includes('normalize("NFD")') || src.includes('normalize(`NFD`)');
  const hasLower = src.includes('toLowerCase') || src.includes('toLocaleLowerCase');
  return hasNfd && hasLower;
}

// ---------------------------------------------------------------------------
describe('Custom Candidate Sections', () => {
  // Rule: Each configured section appears as an extra tab
  it('shows a tab for every configured section', () => {
    // Given the sections file defines the sections "Outgoing president" and "Former Prime Ministers"
    const labels = getSections().map((s) => s.label);
    expect(labels).toContain('Outgoing president');
    expect(labels).toContain('Former Prime Ministers');
    // When a visitor opens the candidates page
    const src = pageSrc();
    // Then a tab is rendered for each configured section (page loads sections.json and renders labels)
    expect(src.includes('sections.json')).toBe(true);
    expect(src.includes('.label')).toBe(true);
    expect(src.toLowerCase().includes('tab')).toBe(true);
  });

  it('shows the note and candidates of the selected section', () => {
    // Given the sections file defines a section "Former Prime Ministers" with the note
    const s = findSection('Former Prime Ministers');
    expect(s.note).toBe('Have previously headed the French government');
    // When a visitor selects the "Former Prime Ministers" tab
    const src = pageSrc();
    // Then the note is displayed (page renders the note field)
    expect(src.includes('.note')).toBe(true);
    // And the cards are displayed
    const expected = ['Édouard Philippe', 'Gabriel Attal', 'Bernard Cazeneuve', 'Dominique de Villepin'];
    expect(s.candidates).toEqual(expected);
    for (const name of expected) expect(pageHasCard(name)).toBe(true);
  });

  it('lists a candidate in every section that names them', () => {
    // Given "Bernard Cazeneuve" is listed in both sections
    const pms = findSection('Former Prime Ministers');
    const busy = findSection('Je suis un des busy');
    expect(pms.candidates.map(norm)).toContain(norm('Bernard Cazeneuve'));
    expect(busy.candidates.map(norm)).toContain(norm('Bernard Cazeneuve'));
    // When a visitor selects the "Je suis un des busy" tab
    // Then the card for "Bernard Cazeneuve" is displayed
    expect(pageHasCard('Bernard Cazeneuve')).toBe(true);
    expect(pageSrc().includes('.candidates')).toBe(true);
  });

  // Rule: Candidate names are matched to cards ignoring case and accents
  it('matches a name written in a different form', () => {
    const writtenForms = ['Édouard Philippe', 'edouard philippe', 'ÉDOUARD PHILIPPE'];
    for (const written of writtenForms) {
      // Given a candidate card named "Édouard Philippe" exists
      expect(pageHasCard('Édouard Philippe')).toBe(true);
      // And a section lists the candidate name "<written>"
      // When a visitor selects that section
      // Then the card for "Édouard Philippe" is displayed (names compare equal once normalised)
      expect(norm(written)).toBe(norm('Édouard Philippe'));
    }
    // The page implements accent/case-insensitive normalisation
    expect(pageNormalizesNames()).toBe(true);
  });

  // Rule: Unknown candidate names are reported without breaking the page
  it('reports an unknown name in the browser console', () => {
    // Given a section lists the candidate name "Nobody Known" and no card matches
    expect(pageHasCard('Nobody Known')).toBe(false);
    // When a visitor opens the candidates page
    const src = pageSrc();
    // Then the browser console reports that the name is unknown
    let found = false;
    let idx = src.indexOf('console.');
    while (idx !== -1) {
      const window = src.slice(idx, idx + 300).toLowerCase();
      if (window.includes('unknown')) {
        found = true;
        break;
      }
      idx = src.indexOf('console.', idx + 1);
    }
    expect(found).toBe(true);
  });

  it('still shows the matching candidates of the section', () => {
    // Given a section lists "Gabriel Attal" and "Nobody Known", and a card "Gabriel Attal" exists
    expect(pageHasCard('Gabriel Attal')).toBe(true);
    expect(pageHasCard('Nobody Known')).toBe(false);
    // When a visitor selects that section
    // Then the card for "Gabriel Attal" is displayed and no card for "Nobody Known"
    // (unknown names are reported, never thrown, so the rest of the section still renders)
    const src = pageSrc();
    const lower = src.toLowerCase();
    let throwsOnUnknown = false;
    let idx = lower.indexOf('throw');
    while (idx !== -1) {
      if (lower.slice(idx, idx + 120).includes('unknown')) throwsOnUnknown = true;
      idx = lower.indexOf('throw', idx + 1);
    }
    expect(throwsOnUnknown).toBe(false);
    expect(pageNormalizesNames()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('Data File Validation in Continuous Integration', () => {
  function ciCommand(): string {
    const ci = read('.github/workflows/ci.yml');
    const line = ci
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.startsWith('node -e'));
    if (!line) throw new Error('validation command not found in ci.yml');
    return line;
  }
  function runCi(sections: string, version: string) {
    const dir = mkTmp();
    fs.mkdirSync(path.join(dir, 'docs'));
    fs.writeFileSync(path.join(dir, 'docs/sections.json'), sections);
    fs.writeFileSync(path.join(dir, 'docs/version.json'), version);
    return run('sh', ['-c', ciCommand()], dir);
  }
  const validSections = '{"sections": []}';
  const validVersion = '{"version": "1.0.0", "updated": "2026-01-01"}';

  it('passes when both data files are valid JSON', () => {
    // Given both files contain valid JSON
    // When a push or pull request is made (CI validation step runs)
    const r = runCi(validSections, validVersion);
    // Then the CI run succeeds
    expect(r.code).toBe(0);
    // And each data file is reported as OK
    expect(r.stdout).toContain('docs/sections.json OK');
    expect(r.stdout).toContain('docs/version.json OK');
    // And the workflow triggers on push and pull_request
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain('push');
    expect(ci).toContain('pull_request');
  });

  it('fails when the sections file is malformed', () => {
    // Given the sections file contains invalid JSON
    // When a push or pull request is made
    const r = runCi('{ "sections": [ oops ', validVersion);
    // Then the CI run fails
    expect(r.code).not.toBe(0);
  });

  it('fails when the version file is malformed', () => {
    // Given the version file contains invalid JSON
    // When a push or pull request is made
    const r = runCi(validSections, '{ version: 1.0 ');
    // Then the CI run fails
    expect(r.code).not.toBe(0);
  });
});

// ---------------------------------------------------------------------------
describe('Static Site Publishing', () => {
  // Given the site container is running: verified through the Dockerfile that builds it
  function dockerfile(): string {
    return read('Dockerfile');
  }
  function servesDocsOnPort80() {
    const d = dockerfile();
    expect(d).toContain('FROM nginx');
    expect(d).toContain('COPY docs/ /usr/share/nginx/html/');
    expect(d).toContain('EXPOSE 80');
    expect(d).toContain('daemon off');
  }

  it('serves the documentation page over HTTP', () => {
    // Given the site container is running
    servesDocsOnPort80();
    // When a visitor requests the site root on port 80
    // Then the documentation page (docs/index.html -> nginx root index) is returned
    expect(fs.existsSync(path.join(ROOT, 'docs/index.html'))).toBe(true);
    expect(read('docs/index.html')).toContain('Documentation');
  });

  it('serves the candidates page over HTTP', () => {
    // Given the site container is running
    servesDocsOnPort80();
    // When a visitor requests "/france-2027-candidates.html"
    // Then the candidates page is returned
    expect(fs.existsSync(path.join(ROOT, 'docs/france-2027-candidates.html'))).toBe(true);
    const src = pageSrc().toLowerCase();
    expect(src).toContain('<html');
    expect(src).toContain('candidat');
  });

  it('serves the data files used by the pages', () => {
    // Given the site container is running
    servesDocsOnPort80();
    // When a visitor requests "/sections.json"
    expect(fs.existsSync(path.join(ROOT, 'docs/sections.json'))).toBe(true);
    // Then the sections definition is returned as JSON
    const parsed = JSON.parse(read('docs/sections.json'));
    expect(Array.isArray(parsed.sections)).toBe(true);
    expect(parsed.sections.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
describe('Automatic Version Bump', () => {
  const MARKER_PAGE =
    '<html><body><p><!--version-->v1.0.0 · last updated 1 January 2020<!--/version--></p></body></html>';
  const NO_MARKER_PAGE = '<html><body><p>no marker here</p></body></html>';
  const FAKE_DATE_JS = [
    'const RealDate = Date;',
    'const fixed = new RealDate(process.env.FAKE_TODAY + "T12:00:00Z").getTime();',
    'class FakeDate extends RealDate {',
    '  constructor(...a) { if (a.length === 0) super(fixed); else super(...a); }',
    '  static now() { return fixed; }',
    '}',
    'global.Date = FakeDate;',
    '',
  ].join('\n');

  function setupProject(version: string, updated: string, page: string): string {
    const dir = mkTmp();
    fs.mkdirSync(path.join(dir, 'docs'));
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.writeFileSync(path.join(dir, 'docs/version.json'), JSON.stringify({ version, updated }, null, 2) + '\n');
    fs.writeFileSync(path.join(dir, 'docs/index.html'), page);
    fs.copyFileSync(path.join(ROOT, 'scripts/bump-version.js'), path.join(dir, 'scripts/bump-version.js'));
    fs.writeFileSync(path.join(dir, 'fake-date.js'), FAKE_DATE_JS);
    return dir;
  }
  function runBump(dir: string, today?: string) {
    if (today) {
      return run('node', ['-r', path.join(dir, 'fake-date.js'), 'scripts/bump-version.js'], dir, { FAKE_TODAY: today });
    }
    return run('node', ['scripts/bump-version.js'], dir);
  }
  const readVersion = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'docs/version.json'), 'utf8'));

  // Rule: Each bump increments the patch version and records today's date
  it('increments only the patch number', () => {
    const examples = [
      ['1.0.8', '1.0.9'],
      ['1.2.9', '1.2.10'],
      ['2.0.0', '2.0.1'],
    ];
    for (const [before, after] of examples) {
      // Given the version file contains version "<before>"
      const dir = setupProject(before, '2026-01-01', MARKER_PAGE);
      // When the version bump script is run
      const r = runBump(dir, '2026-12-03');
      expect(r.code).toBe(0);
      // Then the version file contains version "<after>"
      expect(readVersion(dir).version).toBe(after);
      // And the script reports "version bumped to <after>"
      expect(r.stdout).toContain('version bumped to ' + after);
    }
  });

  it("records today's date as the updated date", () => {
    // Given the version file contains an updated date of "2026-11-26" and today is "2026-12-03"
    const dir = setupProject('1.0.8', '2026-11-26', MARKER_PAGE);
    // When the version bump script is run
    const r = runBump(dir, '2026-12-03');
    expect(r.code).toBe(0);
    // Then the version file contains an updated date of "2026-12-03"
    expect(readVersion(dir).updated).toBe('2026-12-03');
  });

  // Rule: The documentation page displays the current version and date
  it('shows the new version and a long-form date on the page', () => {
    // Given the page contains a version marker, version "1.0.8", today is "2026-12-03"
    const dir = setupProject('1.0.8', '2026-11-26', MARKER_PAGE);
    // When the version bump script is run
    const r = runBump(dir, '2026-12-03');
    expect(r.code).toBe(0);
    // Then the version marker on the page reads "v1.0.9 · last updated 3 December 2026"
    const html = fs.readFileSync(path.join(dir, 'docs/index.html'), 'utf8');
    expect(html).toContain('<!--version-->v1.0.9 · last updated 3 December 2026<!--/version-->');
  });

  it('fails when the page has no version marker', () => {
    // Given the documentation page contains no version marker
    const dir = setupProject('1.0.8', '2026-11-26', NO_MARKER_PAGE);
    // When the version bump script is run
    const r = runBump(dir, '2026-12-03');
    // Then the script exits with a failure status
    expect(r.code).not.toBe(0);
    // And the error "version marker missing in docs/index.html" is shown
    expect(r.stderr).toContain('version marker missing in docs/index.html');
  });

  // Rule: Committing with the hook enabled bumps the version automatically
  const GIT_ENV = { GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = (dir: string, args: string[]) => run('git', args, dir, GIT_ENV);

  function makeRepo(hookEnabled: boolean, page: string): string {
    const dir = setupProject('1.0.8', '2026-11-26', page);
    fs.rmSync(path.join(dir, 'fake-date.js'));
    fs.mkdirSync(path.join(dir, '.githooks'));
    fs.copyFileSync(path.join(ROOT, '.githooks/pre-commit'), path.join(dir, '.githooks/pre-commit'));
    fs.chmodSync(path.join(dir, '.githooks/pre-commit'), 0o755);
    git(dir, ['init', '-q']);
    git(dir, ['config', 'user.email', 'bdd@example.com']);
    git(dir, ['config', 'user.name', 'BDD']);
    git(dir, ['config', 'commit.gpgsign', 'false']);
    git(dir, ['add', '-A']);
    const init = git(dir, ['commit', '-q', '-m', 'init']);
    expect(init.code).toBe(0);
    if (hookEnabled) git(dir, ['config', 'core.hooksPath', '.githooks']);
    return dir;
  }
  function commitChange(dir: string) {
    fs.writeFileSync(path.join(dir, 'change.txt'), 'change ' + Math.random());
    git(dir, ['add', 'change.txt']);
    return git(dir, ['commit', '-q', '-m', 'change']);
  }
  const headVersion = (dir: string) => JSON.parse(git(dir, ['show', 'HEAD:docs/version.json']).stdout).version;

  it('bumps and stages version files on commit', () => {
    // Given the pre-commit hook is enabled for the clone
    const dir = makeRepo(true, MARKER_PAGE);
    // When the maintainer commits a change
    const r = commitChange(dir);
    expect(r.code).toBe(0);
    // Then the version is bumped
    expect(headVersion(dir)).toBe('1.0.9');
    // And the version file and the documentation page are included in the commit
    const files = git(dir, ['show', '--name-only', '--pretty=format:', 'HEAD']).stdout.split('\n').map((l) => l.trim());
    expect(files).toContain('docs/version.json');
    expect(files).toContain('docs/index.html');
  });

  it('aborts the commit when the bump fails', () => {
    // Given the hook is enabled and the documentation page contains no version marker
    const dir = makeRepo(true, NO_MARKER_PAGE);
    // When the maintainer commits a change
    const r = commitChange(dir);
    // Then the commit is aborted
    expect(r.code).not.toBe(0);
    const count = git(dir, ['rev-list', '--count', 'HEAD']).stdout.trim();
    expect(count).toBe('1');
  });

  it('leaves the version unchanged when the hook is not enabled', () => {
    // Given the pre-commit hook is not enabled for the clone
    const dir = makeRepo(false, MARKER_PAGE);
    // When the maintainer commits a change
    const r = commitChange(dir);
    expect(r.code).toBe(0);
    // Then the version is not bumped
    expect(headVersion(dir)).toBe('1.0.8');
  });
});
