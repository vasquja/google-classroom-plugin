// Runs probe/Code.gs against a fake Classroom and Drive, so the probe's logic can be
// checked without a Google account.  Usage: node tests/probe.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const code = readFileSync(join(here, '..', 'probe', 'Code.gs'), 'utf8');
const manifest = JSON.parse(readFileSync(join(here, '..', 'probe', 'appsscript.json'), 'utf8'));

const PDF = 'application/pdf';
const DOC = 'application/vnd.google-apps.document';
const JPG = 'image/jpeg';

// What the real APIs accept, copied from Google's discovery documents (Classroom v1, Drive v3).
// The fakes refuse anything else, so a misspelt parameter or field fails here and not in the browser.
const COURSES_LIST_PARAMS = ['courseStates', 'pageSize', 'pageToken', 'studentId', 'teacherId'];
const POSTS_LIST_PARAMS = ['orderBy', 'pageSize', 'pageToken'];
const DRIVE_FIELDS = 'id,name,mimeType,size,modifiedTime,md5Checksum,capabilities(canDownload),shortcutDetails(targetId,targetMimeType)';
const DRIVE_PARAMS = { details: ['fields', 'supportsAllDrives'], media: ['alt', 'supportsAllDrives'], export: ['mimeType'] };

function response(status, body, contentType, headerName) {
  const bytes = typeof body === 'string' ? Buffer.from(body) : body;
  return {
    getResponseCode: () => status,
    getContentText: () => bytes.toString('utf8'),
    getContent: () => Array.from(bytes),
    getHeaders: () => ({ [headerName || 'Content-Type']: contentType || 'application/json' }),
  };
}

function apiError(status, reason, message) {
  return response(status, JSON.stringify({ error: { code: status, message, errors: [{ reason }] } }));
}

function onlyKnown(names, allowed, what) {
  for (const name of names) assert.ok(allowed.includes(name), `${what}: unknown parameter ${name}`);
}

/**
 * world.files: id -> { name, mimeType, size, canDownload, status }   (status: http code for the details call)
 * world.posts: { announcement: [], material: [], coursework: [] }     or a thrown error per kind
 * world.postsByCourse: course id -> the same, for worlds with several classes
 * world.granted: scopes the fake account granted (default: all in the manifest); null = cannot be read
 */
function run(world, source) {
  const lines = [];
  const fetches = [];
  const calls = [];
  const granted = world.granted === undefined ? manifest.oauthScopes : world.granted;
  const sandbox = {
    console: { log: (line) => lines.push(String(line)) },
    ScriptApp: {
      AuthMode: { FULL: 'FULL' },
      getOAuthToken: () => 'test-token',
      requireAllScopes: world.requireAllScopes === undefined ? () => {} : world.requireAllScopes,   // null: not in this runtime
      getAuthorizationInfo: (mode) => {
        assert.equal(mode, 'FULL');
        return { getAuthorizedScopes: () => granted };
      },
    },
    UrlFetchApp: {
      fetch(url, options) {
        fetches.push({ url, options });
        assert.equal(options.headers.Authorization, 'Bearer test-token');
        assert.equal(options.muteHttpExceptions, true);
        const m = /^https:\/\/www\.googleapis\.com\/drive\/v3\/files\/([^/?]+)(\/export)?\?(.*)$/.exec(url);
        assert.ok(m, 'unexpected URL ' + url);
        const file = world.files[decodeURIComponent(m[1])];
        const query = new URLSearchParams(m[3]);
        if (m[2]) {                                   // export
          onlyKnown([...query.keys()], DRIVE_PARAMS.export, 'files.export');
          assert.equal(query.get('mimeType'), PDF);
          if (!file) return apiError(404, 'notFound', 'File not found.');
          if (file.exportFails) return apiError(403, 'cannotExportFile', 'This file cannot be exported.');
          return response(200, Buffer.alloc(2048, 1), PDF, world.headerName);
        }
        if (query.get('alt') === 'media') {           // download
          onlyKnown([...query.keys()], DRIVE_PARAMS.media, 'files.get media');
          if (!file) return apiError(404, 'notFound', 'File not found.');
          if (file.canDownload === false) return apiError(403, 'cannotDownloadFile', 'Download is disabled.');
          const ranged = options.headers.Range !== undefined;
          if (ranged) assert.equal(options.headers.Range, 'bytes=0-1048575');
          return response(ranged ? 206 : 200, Buffer.alloc(ranged ? 1048576 : 4096, 2), file.mimeType, world.headerName);
        }
        onlyKnown([...query.keys()], DRIVE_PARAMS.details, 'files.get');
        assert.equal(query.get('fields'), DRIVE_FIELDS);
        assert.equal(query.get('supportsAllDrives'), 'true');
        if (world.driveOff) {
          return apiError(403, 'accessNotConfigured', 'Drive API has not been used in project 1 before or it is disabled.');
        }
        if (!file) return apiError(404, 'notFound', 'File not found.');
        if (file.status && file.status !== 200) return apiError(file.status, 'notFound', 'File not found.');
        if (file.body !== undefined) return response(200, file.body, 'text/html');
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
        calls.push({ kind, courseId, args });
        onlyKnown(Object.keys(args), POSTS_LIST_PARAMS, kind + '.list');
        assert.equal(args.orderBy, 'updateTime desc');
        assert.equal(args.pageSize, 20);
        const posts = (world.postsByCourse ? world.postsByCourse[courseId] : world.posts)[kind];
        if (posts instanceof Error) throw posts;
        return { [field]: posts, nextPageToken: world.morePosts ? 'next' : undefined };
      },
    });
    sandbox.Classroom = {
      Courses: {
        list(args) {
          calls.push({ kind: 'courses', args });
          onlyKnown(Object.keys(args), COURSES_LIST_PARAMS, 'courses.list');
          if (args.courseStates !== undefined) assert.deepEqual([...args.courseStates], ['ACTIVE']);
          if (world.coursesError) throw world.coursesError;
          if (args.studentId === 'me' && world.onlyWithoutStudentId) return {};
          if (args.courseStates !== undefined && world.onlyArchived) return {};
          return { courses: world.courses };
        },
        Announcements: lister('announcement', 'announcements'),
        CourseWorkMaterials: lister('material', 'courseWorkMaterial'),
        CourseWork: lister('coursework', 'courseWork'),
      },
    };
  }
  vm.createContext(sandbox);
  vm.runInContext(source || code, sandbox, { filename: 'Code.gs' });
  let verdict;
  let thrown;
  try {
    verdict = vm.runInContext('probe()', sandbox);
  } catch (e) {
    thrown = e;
  }
  return { lines, fetches, calls, verdict, thrown, text: lines.join('\n') };
}

const course = { id: '111', name: 'Sample Class', courseState: 'ACTIVE', ownerId: '900' };
const file = (id, title) => ({ driveFile: { driveFile: { id, title }, shareMode: 'VIEW' } });
const post = (id, updateTime, extra) => ({
  id, creationTime: updateTime, updateTime, creatorUserId: '900', state: 'PUBLISHED', ...extra,
});
const noPosts = { announcement: [], material: [], coursework: [] };
const onePdf = {
  courses: [course],
  posts: { announcement: [post('a1', '2026-01-05T10:00:00Z', { text: 'Flyer', materials: [file('f1', 'Flyer.pdf')] })], material: [], coursework: [] },
  files: { f1: { name: 'Flyer.pdf', mimeType: PDF, size: '10' } },
};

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
    assert.match(r.text, /SCOPES ok: all 6 permissions granted/);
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
    // the class list is asked for the way the API documents it
    assert.deepEqual({ ...r.calls[0].args, courseStates: [...r.calls[0].args.courseStates] },
      { studentId: 'me', courseStates: ['ACTIVE'], pageSize: 5 });
    // the report states its own length, so a cut-off paste can be noticed
    const countLine = r.lines.findIndex((l) => l.startsWith('SUMMARY report lines above this one='));
    assert.equal(r.lines[countLine], 'SUMMARY report lines above this one=' + countLine);
    assert.equal(countLine, r.lines.length - 3);
    assert.ok(r.lines.every((l) => l.length <= 450), 'a report line is longer than 450 characters');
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

  'says how to switch an API on when Google reports it is off'() {
    const off = run({ coursesError: new Error('API call to classroom.courses.list failed with error: Google Classroom API has not been used in project 1 before or it is disabled.'), courses: [], posts: {}, files: {} });
    assert.match(off.text, /CLASSES FAILED \(as student\): .* HINT: this API is not switched on/);
    const drive = run({ ...onePdf, driveOff: true });
    assert.match(drive.text, /FILE id=f1 http=403 reason=accessNotConfigured .* HINT: this API is not switched on/);
    assert.match(drive.verdict, /^PARTIAL: posts are readable; no attachment could be tested for download/);
  },

  'falls back to listing without the student filter'() {
    const r = run({ onlyWithoutStudentId: true, courses: [course], posts: noPosts, files: {} });
    assert.match(r.text, /CLASSES ok \(as student\): 0/);
    assert.match(r.text, /CLASSES ok \(any role\): 1/);
    assert.match(r.verdict, /^UNCLEAR/);
  },

  'finds a class that is no longer active'() {
    const r = run({ onlyArchived: true, courses: [{ ...course, courseState: 'ARCHIVED' }], posts: noPosts, files: {} });
    assert.match(r.text, /CLASSES ok \(any role\): 0/);
    assert.match(r.text, /CLASSES ok \(any role, any state\): 1/);
    assert.match(r.text, /CLASS 1 "Sample Class" id=111 state=ARCHIVED/);
    const none = run({ courses: [], posts: noPosts, files: {} });
    assert.match(none.verdict, /^NO-GO: this account sees no classes/);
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
    assert.match(r.verdict, /1 of 3 post lists FAILED/);
  },

  'a post list that fails is never reported as a plain GO'() {
    const r = run({
      ...onePdf,
      posts: { announcement: new Error('The caller does not have permission'), material: [], coursework: onePdf.posts.announcement },
    });
    assert.match(r.text, /SUMMARY downloads tried=1 worked=1/);
    assert.equal(r.verdict, 'GO, with gaps: posts are readable and 1 of 1 attachments downloaded. 1 of 3 post lists FAILED (see LIST lines).');
    const empty = run({ courses: [course], posts: { announcement: [], material: new Error('denied'), coursework: [] }, files: {} });
    assert.equal(empty.verdict, 'UNCLEAR: the post lists that could be read are empty. 1 of 3 post lists FAILED (see LIST lines).');
    const none = run({ courses: [course], posts: { announcement: new Error('x'), material: new Error('x'), coursework: new Error('x') }, files: {} });
    assert.match(none.verdict, /^NO-GO: classes are listed but no post list could be read/);
  },

  'each class is reported under its own CLASS line'() {
    const r = run({
      courses: [course, { id: '222', name: 'Other Class', courseState: 'ACTIVE', ownerId: '901' }],
      postsByCourse: {
        111: onePdf.posts,
        222: { announcement: new Error('denied'), material: new Error('denied'), coursework: new Error('denied') },
      },
      files: onePdf.files,
    });
    const at = (re) => r.lines.findIndex((l) => re.test(l));
    assert.ok(at(/^CLASS 1 "Sample Class"/) < at(/^LIST announcement ok: 1/));
    assert.ok(at(/^LIST coursework ok: 0/) < at(/^CLASS 2 "Other Class"/));
    assert.ok(at(/^CLASS 2 "Other Class"/) < at(/^LIST announcement FAILED/));
    assert.match(r.verdict, /^GO, with gaps: .* 3 of 6 post lists FAILED/);
  },

  'a failed export is a gap, not a GO'() {
    const r = run({
      courses: [course],
      posts: { announcement: [post('a1', '2026-01-05T10:00:00Z', { text: 'Two', materials: [file('f1', 'Flyer.pdf'), file('d1', 'Doc')] })], material: [], coursework: [] },
      files: { f1: { name: 'Flyer.pdf', mimeType: PDF, size: '10' }, d1: { name: 'Doc', mimeType: DOC, exportFails: true } },
    });
    assert.match(r.text, /GET "Doc" \(export to PDF\) http=403 reason=cannotExportFile/);
    assert.equal(r.verdict, 'GO, with gaps: posts are readable and 1 of 2 attachments downloaded.');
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

  'files that cannot be fetched do not use up the download slots'() {
    const kinds = ['folder', 'form', 'site', 'map'];
    const materials = [];
    const files = {};
    kinds.forEach((kind, i) => {
      materials.push(file('n' + i, 'native' + i));
      files['n' + i] = { name: 'native' + i, mimeType: 'application/vnd.google-apps.' + kind };
    });
    for (let i = 0; i < 6; i++) {
      materials.push(file('p' + i, 'doc' + i + '.pdf'));
      files['p' + i] = { name: 'doc' + i + '.pdf', mimeType: PDF, size: '10' };
    }
    const r = run({ courses: [course], posts: { announcement: [post('a1', '2026-01-05T10:00:00Z', { text: 'Mixed', materials })], material: [], coursework: [] }, files });
    assert.match(r.text, /SUMMARY downloads tried=4 worked=4/);
    assert.match(r.verdict, /^GO: /);
    const foldersOnly = run({
      courses: [course],
      posts: { announcement: [post('a1', '2026-01-05T10:00:00Z', { text: 'Photos', materials: [file('n0', 'Photos')] })], material: [], coursework: [] },
      files: { n0: files.n0 },
    });
    assert.match(foldersOnly.verdict, /^PARTIAL: posts are readable; no attachment could be tested for download \(see FILE and GET lines\)/);
  },

  'a permission left unticked is never swallowed'() {
    const granted = manifest.oauthScopes.filter((scope) => !scope.endsWith('/drive.readonly'));
    // Google's call ends the run: the error is passed on (that is what makes Google ask again),
    // nothing is read, and the log already says why and what to do.
    const ended = run({ ...onePdf, granted, requireAllScopes: () => { throw new Error('Authorization is required'); } });
    assert.match(String(ended.thrown), /Authorization is required/);
    assert.equal(ended.lines[2], 'SCOPES MISSING: drive.readonly');
    assert.match(ended.lines[3], /^NEXT: if Google asks for permission again now, tick every box/);
    assert.equal(ended.lines.length, 4);
    assert.equal(ended.calls.length + ended.fetches.length, 0);
    // Google's call passes although the list says otherwise: go on, but say so in the verdict.
    const doubt = run({ ...onePdf, granted });
    assert.match(doubt.text, /SCOPES unclear: Google let the run continue although the granted list lacks drive\.readonly/);
    assert.match(doubt.verdict, /^GO: .* CAUTION: the granted list lacks drive\.readonly/);
    // No such call in this runtime: the list decides, and the report is complete.
    const stopped = run({ ...onePdf, granted, requireAllScopes: null });
    assert.match(stopped.verdict, /^STOPPED: not every permission was granted/);
    assert.match(stopped.lines.at(-2), /^RESULT STOPPED: /);
    assert.equal(stopped.lines.at(-1), '----- to here -----');
    assert.equal(stopped.calls.length + stopped.fetches.length, 0);
  },

  'a grant list that cannot be read does not block the run'() {
    for (const granted of [null, [], ['openid']]) {
      const r = run({ ...onePdf, granted });
      assert.match(r.text, /SCOPES ok \(requireAllScopes passed; the granted list could not be read\)/);
      assert.equal(r.verdict, 'GO: posts are readable and attachments download.');
    }
    const neither = run({ ...onePdf, granted: null, requireAllScopes: null });
    assert.match(neither.text, /SCOPES not checked \(this runtime cannot report them\)/);
    assert.equal(neither.verdict, 'GO: posts are readable and attachments download.');
    const ended = run({ ...onePdf, granted: null, requireAllScopes: () => { throw new Error('Authorization is required'); } });
    assert.match(String(ended.thrown), /Authorization is required/);
    assert.equal(ended.calls.length, 0);
  },

  'the script and the manifest ask for the same permissions and services'() {
    const sandbox = {};
    vm.createContext(sandbox);
    vm.runInContext(code, sandbox);
    assert.deepEqual([...vm.runInContext('SCOPES', sandbox)], manifest.oauthScopes);
    assert.deepEqual(manifest.oauthScopes, [
      'https://www.googleapis.com/auth/classroom.courses.readonly',
      'https://www.googleapis.com/auth/classroom.announcements.readonly',
      'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
      'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
      'https://www.googleapis.com/auth/drive.readonly',
      'https://www.googleapis.com/auth/script.external_request',
    ]);
    assert.deepEqual(manifest.dependencies.enabledAdvancedServices, [
      { userSymbol: 'Classroom', version: 'v1', serviceId: 'classroom' },
      { userSymbol: 'Drive', version: 'v3', serviceId: 'drive' },
    ]);
    assert.equal(manifest.runtimeVersion, 'V8');
  },

  'a crash still ends with a RESULT line and the end marker'() {
    const bad = post('a1', '2026-01-05T10:00:00Z', { text: 'x' });
    Object.defineProperty(bad, 'materials', { get() { throw new Error('boom'); } });
    const r = run({ courses: [course], posts: { announcement: [bad], material: [], coursework: [] }, files: {} });
    assert.match(r.verdict, /^ERROR: the probe itself failed: boom/);
    assert.match(r.lines.at(-2), /^RESULT ERROR: /);
    assert.equal(r.lines.at(-1), '----- to here -----');
    // A details reply that is not JSON costs one FILE line, not the run.
    const html = run({ ...onePdf, files: { f1: { body: '<html>Sorry</html>' } } });
    assert.match(html.text, /FILE id=f1 FAILED: /);
    assert.match(html.verdict, /^PARTIAL: /);
  },

  'a long class stays short enough to copy'() {
    const many = (kind) => Array.from({ length: 20 }, (_, i) => post(kind + i, '2026-01-05T10:00:00Z', {
      text: 'Post ' + i, title: 'Post ' + i, materials: Array.from({ length: 20 }, (_, j) => ({ link: { url: 'https://example.org/' + j, title: 'L' + j } })),
    }));
    const posts = { announcement: many('a'), material: many('m'), coursework: many('w') };
    const r = run({ courses: [course, { ...course, id: '222' }], postsByCourse: { 111: posts, 222: posts }, files: {}, morePosts: true });
    assert.match(r.text, /LIST announcement ok: 20 \(more exist\)/);
    assert.match(r.text, /SUMMARY classes=2 announcements=40 materials=40 coursework=40 listsOk=6 listErrors=0/);
    assert.match(r.text, /SUMMARY posts counted but not printed=115 \(limit of 120 detail lines\)/);
    assert.ok(r.lines.length <= 150, 'report has ' + r.lines.length + ' lines');
  },

  'response headers are found whatever their capitalisation'() {
    for (const headerName of ['Content-Type', 'content-type', 'Content-type']) {
      const r = run({ ...onePdf, headerName });
      assert.match(r.text, /GET "Flyer\.pdf" \(download\) http=200 bytes=4096 as=application\/pdf/);
    }
  },

  'post text can be left out of the report'() {
    const withoutText = code.replace('var SHOW_TEXT = true;', 'var SHOW_TEXT = false;');
    assert.notEqual(withoutText, code);
    const world = { courses: [course], posts: { announcement: [post('a1', '2026-01-05T10:00:00Z', { text: 'PRIVATE WORDS' })], material: [], coursework: [] }, files: {} };
    assert.ok(run(world).text.includes('PRIVATE WORDS'));
    assert.ok(!run(world, withoutText).text.includes('PRIVATE WORDS'));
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
