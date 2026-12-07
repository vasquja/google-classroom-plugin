// Runs probe/Code.gs against a fake Classroom and Drive, so the probe's logic can be
// checked without a Google account.  Usage: node tests/probe.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const code = readFileSync(join(here, '..', 'probe', 'Code.gs'), 'utf8');

const PDF = 'application/pdf';
const DOC = 'application/vnd.google-apps.document';
const JPG = 'image/jpeg';

function response(status, body, contentType) {
  const bytes = typeof body === 'string' ? Buffer.from(body) : body;
  return {
    getResponseCode: () => status,
    getContentText: () => bytes.toString('utf8'),
    getContent: () => Array.from(bytes),
    getHeaders: () => ({ 'Content-Type': contentType || 'application/json' }),
  };
}

function apiError(status, reason, message) {
  return response(status, JSON.stringify({ error: { code: status, message, errors: [{ reason }] } }));
}

/**
 * world.files: id -> { name, mimeType, size, canDownload, status }   (status: http code for the details call)
 * world.posts: { announcement: [], material: [], coursework: [] }     or a thrown error per kind
 */
function run(world) {
  const lines = [];
  const fetches = [];
  const sandbox = {
    console: { log: (line) => lines.push(String(line)) },
    ScriptApp: {
      AuthMode: { FULL: 'FULL' },
      getOAuthToken: () => 'test-token',
      requireAllScopes: world.requireAllScopes === undefined ? () => {} : world.requireAllScopes,
    },
    UrlFetchApp: {
      fetch(url, options) {
        fetches.push({ url, options });
        assert.equal(options.headers.Authorization, 'Bearer test-token');
        assert.equal(options.muteHttpExceptions, true);
        const m = /^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/([^/?]+)(\/export)?\?(.*)$/.exec(url);
        assert.ok(m, 'unexpected URL ' + url);
        const file = world.files[decodeURIComponent(m[1])];
        if (!file) return apiError(404, 'notFound', 'File not found.');
        const query = new URLSearchParams(m[3]);
        if (m[2]) {                                   // export
          assert.equal(query.get('mimeType'), PDF);
          if (file.exportFails) return apiError(403, 'cannotExportFile', 'This file cannot be exported.');
          return response(200, Buffer.alloc(2048, 1), PDF);
        }
        if (query.get('alt') === 'media') {           // download
          if (file.canDownload === false) return apiError(403, 'cannotDownloadFile', 'Download is disabled.');
          const ranged = options.headers.Range !== undefined;
          return response(ranged ? 206 : 200, Buffer.alloc(ranged ? 1048576 : 4096, 2), file.mimeType);
        }
        if (file.status && file.status !== 200) return apiError(file.status, 'notFound', 'File not found.');
        assert.ok(query.get('fields').includes('capabilities(canDownload)'));
        assert.equal(query.get('supportsAllDrives'), 'true');
        return response(200, JSON.stringify({
          id: decodeURIComponent(m[1]), name: file.name, mimeType: file.mimeType, size: file.size,
          modifiedTime: '2026-01-02T03:04:05.000Z',
          capabilities: { canDownload: file.canDownload !== false },
          shortcutDetails: file.shortcutDetails,
        }));
      },
    },
  };
  if (!world.noClassroom) {
    const lister = (kind, field) => ({
      list(courseId, args) {
        assert.equal(args.orderBy, 'updateTime desc');
        const posts = world.posts[kind];
        if (posts instanceof Error) throw posts;
        return { [field]: posts };
      },
    });
    sandbox.Classroom = {
      Courses: {
        list(args) {
          if (world.coursesError) throw world.coursesError;
          if (args.studentId === 'me' && world.onlyWithoutStudentId) return {};
          return { courses: world.courses };
        },
        Announcements: lister('announcement', 'announcements'),
        CourseWorkMaterials: lister('material', 'courseWorkMaterial'),
        CourseWork: lister('coursework', 'courseWork'),
      },
    };
  }
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'Code.gs' });
  const verdict = vm.runInContext('probe()', sandbox);
  return { lines, fetches, verdict, text: lines.join('\n') };
}

const course = { id: '111', name: 'Sample Class', courseState: 'ACTIVE', ownerId: '900' };
const file = (id, title) => ({ driveFile: { driveFile: { id, title }, shareMode: 'VIEW' } });
const post = (id, updateTime, extra) => ({
  id, creationTime: updateTime, updateTime, creatorUserId: '900', state: 'PUBLISHED', ...extra,
});

const tests = {
  'reads posts and downloads one file of each type'() {
    const r = run({
      courses: [course],
      posts: {
        announcement: [
          post('a1', '2026-01-05T10:00:00Z', { text: 'Snack list', materials: [file('f-pdf', 'Snack list.pdf')] }),
          post('a2', '2026-01-04T10:00:00Z', { text: 'Photos from today', materials: [file('f-jpg', 'photo.jpg')] }),
          post('a3', '2026-01-03T10:00:00Z', {
            text: 'A long newsletter text that has more than forty characters in it, clearly.',
            materials: [file('f-doc', 'Newsletter'), { link: { url: 'https://example.org/signup?x=1', title: 'Sign up' } }],
          }),
          post('a4', '2026-01-02T10:00:00Z', { text: 'No attachments here' }),
        ],
        material: [post('m1', '2026-01-01T10:00:00Z', { title: 'Handbook', description: '', materials: [file('f-pdf', 'Snack list.pdf'), { form: { title: 'Survey' } }] })],
        coursework: [post('w1', '2025-12-30T10:00:00Z', { title: 'Return the slip', dueDate: { year: 2026, month: 1, day: 9 } })],
      },
      files: {
        'f-pdf': { name: 'Snack list.pdf', mimeType: PDF, size: '12345' },
        'f-jpg': { name: 'photo.jpg', mimeType: JPG, size: '999' },
        'f-doc': { name: 'Newsletter', mimeType: DOC },
      },
    });
    assert.match(r.text, /SCOPES ok/);
    assert.match(r.text, /CLASSES ok \(as student\): 1/);
    assert.match(r.text, /LIST announcement ok: 4/);
    assert.match(r.text, /LIST material ok: 1/);
    assert.match(r.text, /LIST coursework ok: 1/);
    assert.match(r.text, /due=2026-1-9 \(UTC\)/);
    assert.match(r.text, /ATTACH link "Sign up" host=example\.org/);
    assert.match(r.text, /GET "Newsletter" \(export to PDF\) http=200 bytes=2048/);
    assert.match(r.text, /GET "Snack list\.pdf" \(download\) http=200 bytes=4096 as=application\/pdf/);
    assert.match(r.text, /SUMMARY posts with file attachments=4, of those with little or no text=3/);
    assert.match(r.text, /SUMMARY attachment kinds: driveFile=4, link=1, form=1/);
    assert.match(r.text, /SUMMARY downloads tried=3 worked=3/);
    assert.equal(r.verdict, 'GO: posts are readable and attachments download.');
    assert.equal(r.lines[0], '----- copy from here -----');
    assert.equal(r.lines.at(-1), '----- to here -----');
    // the same file attached to two posts is checked once
    assert.equal(r.fetches.filter((f) => f.url.includes('f-pdf') && f.url.includes('fields=')).length, 1);
  },

  'says what to do when the Classroom service is missing'() {
    const r = run({ noClassroom: true, courses: [], posts: {}, files: {} });
    assert.match(r.text, /CLASSES FAILED: the Classroom service is not added/);
    assert.match(r.verdict, /^NO-GO: the class list could not be read/);
  },

  'reports an API refusal for the class list'() {
    const r = run({ coursesError: new Error('GoogleJsonResponseException: API call to classroom.courses.list failed with error: The caller does not have permission'), courses: [], posts: {}, files: {} });
    assert.match(r.text, /CLASSES FAILED \(as student\): .*does not have permission/);
    assert.match(r.verdict, /^NO-GO/);
  },

  'falls back to listing without the student filter'() {
    const r = run({ onlyWithoutStudentId: true, courses: [course], posts: { announcement: [], material: [], coursework: [] }, files: {} });
    assert.match(r.text, /CLASSES ok \(as student\): 0/);
    assert.match(r.text, /CLASSES ok \(any role\): 1/);
    assert.match(r.verdict, /^UNCLEAR/);
  },

  'posts readable but downloads blocked is PARTIAL'() {
    const r = run({
      courses: [course],
      posts: {
        announcement: [post('a1', '2026-01-05T10:00:00Z', { text: 'Flyer', materials: [file('f-locked', 'Flyer.pdf'), file('f-gone', 'Old.pdf')] })],
        material: new Error('The caller does not have permission'),
        coursework: [],
      },
      files: {
        'f-locked': { name: 'Flyer.pdf', mimeType: PDF, size: '100', canDownload: false },
        'f-gone': { name: 'Old.pdf', mimeType: PDF, status: 404 },
      },
    });
    assert.match(r.text, /LIST material FAILED: The caller does not have permission/);
    assert.match(r.text, /FILE id=f-gone http=404 reason=notFound/);
    assert.match(r.text, /canDownload=false/);
    assert.match(r.text, /GET "Flyer\.pdf" \(download\) http=403 reason=cannotDownloadFile/);
    assert.match(r.text, /SUMMARY downloads tried=1 worked=0/);
    assert.match(r.verdict, /^PARTIAL: posts are readable; attachments could NOT be downloaded/);
  },

  'large files are sampled, folders are skipped, shortcuts are followed once'() {
    const r = run({
      courses: [course],
      posts: {
        announcement: [post('a1', '2026-01-05T10:00:00Z', {
          text: 'Mixed', materials: [file('f-big', 'Video.mp4'), file('f-folder', 'Photos'), file('f-short', 'Shortcut')],
        })],
        material: [], coursework: [],
      },
      files: {
        'f-big': { name: 'Video.mp4', mimeType: 'video/mp4', size: String(40 * 1024 * 1024) },
        'f-folder': { name: 'Photos', mimeType: 'application/vnd.google-apps.folder' },
        'f-short': { name: 'Shortcut', mimeType: 'application/vnd.google-apps.shortcut', shortcutDetails: { targetId: 'f-target', targetMimeType: PDF } },
        'f-target': { name: 'Target.pdf', mimeType: PDF, size: '10' },
      },
    });
    assert.match(r.text, /GET "Video\.mp4" \(download, first megabyte only\) http=206 bytes=1048576/);
    assert.match(r.text, /GET "Photos" skipped: a folder is not a downloadable file/);
    assert.match(r.text, /FILE "Target\.pdf" type=application\/pdf/);
    assert.match(r.text, /GET "Target\.pdf" \(download\) http=200/);
    assert.match(r.verdict, /^GO: posts are readable and attachments download\./);
  },

  'a missing permission is reported, not fatal'() {
    const r = run({
      requireAllScopes: () => { throw new Error('Missing scopes: drive.readonly'); },
      courses: [course], posts: { announcement: [post('a1', '2026-01-05T10:00:00Z', { text: 'Hello there' })], material: [], coursework: [] }, files: {},
    });
    assert.match(r.text, /SCOPES PROBLEM: Missing scopes: drive\.readonly/);
    assert.match(r.verdict, /^PARTIAL: posts are readable; no file attachments were found/);
  },

  'post text can be left out of the report'() {
    const sandboxed = code.replace('var SHOW_TEXT = true;', 'var SHOW_TEXT = false;');
    assert.notEqual(sandboxed, code);
    const lines = [];
    const sandbox = {
      console: { log: (l) => lines.push(String(l)) },
      ScriptApp: { AuthMode: { FULL: 1 }, getOAuthToken: () => 't', requireAllScopes() {} },
      UrlFetchApp: { fetch() { throw new Error('not expected'); } },
      Classroom: { Courses: {
        list: () => ({ courses: [course] }),
        Announcements: { list: () => ({ announcements: [post('a1', '2026-01-05T10:00:00Z', { text: 'PRIVATE WORDS' })] }) },
        CourseWorkMaterials: { list: () => ({}) },
        CourseWork: { list: () => ({}) },
      } },
    };
    vm.createContext(sandbox);
    vm.runInContext(sandboxed, sandbox);
    vm.runInContext('probe()', sandbox);
    assert.ok(!lines.join('\n').includes('PRIVATE WORDS'));
  },
};

let failed = 0;
for (const [name, fn] of Object.entries(tests)) {
  try {
    fn();
    console.log('ok   ' + name);
  } catch (e) {
    failed++;
    console.log('FAIL ' + name + '\n     ' + String(e && e.message).split('\n').join('\n     '));
  }
}
console.log(failed ? `${failed} failed` : `all ${Object.keys(tests).length} passed`);
process.exit(failed ? 1 : 0);
