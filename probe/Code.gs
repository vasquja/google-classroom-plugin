/**
 * Classroom reader probe.
 *
 * Answers one question in one run: can the Google account that is enrolled in a
 * class read that class's posts, and download their attachments, from Apps Script?
 *
 * It only reads. It changes nothing and sends nothing outside Google. The one thing it
 * writes is its report, to this project's execution log, for you to copy.
 *
 * Setup, and how to read the report: probe/README.md in the repository.
 */

var PROBE_VERSION = 2;

var MAX_COURSES = 5;                        // classes to look at
var MAX_POSTS = 20;                         // newest posts per kind, per class
var MAX_DETAIL_LINES = 120;                 // POST and ATTACH lines printed; further posts are only counted
var MAX_FILES_CHECKED = 12;                 // attachments whose details are fetched
var MAX_FILES_DOWNLOADED = 4;               // attachments actually downloaded
var MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024;  // larger files: first megabyte only
var SHOW_TEXT = true;                       // false: leave post text out of the report

var DRIVE = 'https://www.googleapis.com/drive/v3/files/';
var NATIVE = 'application/vnd.google-apps.';
var EXPORTABLE = ['document', 'spreadsheet', 'presentation', 'drawing'];
var SCOPES = [                              // keep identical to oauthScopes in appsscript.json
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.announcements.readonly',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/script.external_request'
];
var LOGGED = 0;                             // report lines written so far

/** Run this one. */
function probe() {
  var s = {
    classes: 0, posts: { announcement: 0, material: 0, coursework: 0 },
    listOk: 0, listErrors: 0, withFiles: 0, filesLittleText: 0,
    detailLines: 0, detailFull: false, detailHidden: 0, scopeNote: '',
    kinds: {}, mimes: {}, posters: {}, files: [], tried: 0, worked: 0
  };
  LOGGED = 0;
  log_('----- copy from here -----');
  log_('PROBE v' + PROBE_VERSION + ' at ' + new Date().toISOString());

  if (!checkScopes_(s)) {
    return finish_(s, 'STOPPED: not every permission was granted (see SCOPES line). Remove classroom-probe at ' +
      'https://myaccount.google.com/connections, run again and tick every box.');
  }

  var verdict;
  try {
    verdict = run_(s);
  } catch (e) {
    verdict = 'ERROR: the probe itself failed: ' + err_(e) + ' @ ' + clip_(e && e.stack, 200);
  }
  return finish_(s, verdict + s.scopeNote);
}

function run_(s) {
  var courses = listCourses_();
  if (!courses) {
    return 'NO-GO: the class list could not be read (see CLASSES lines).';
  }
  s.classes = courses.length;
  if (courses.length === 0) {
    return 'NO-GO: this account sees no classes. Is it the account that joined the class?';
  }
  for (var i = 0; i < courses.length; i++) {
    readCourse_(courses[i], i + 1, s);
  }
  checkFiles_(s);
  return verdict_(s);
}

function verdict_(s) {
  var total = s.posts.announcement + s.posts.material + s.posts.coursework;
  var lists = s.listErrors > 0
    ? ' ' + s.listErrors + ' of ' + (s.listErrors + s.listOk) + ' post lists FAILED (see LIST lines).'
    : '';
  if (s.listOk === 0) {
    return 'NO-GO: classes are listed but no post list could be read (see LIST lines).';
  }
  if (total === 0) {
    return 'UNCLEAR: the post lists that could be read are empty.' + lists;
  }
  if (s.files.length === 0) {
    return 'PARTIAL: posts are readable; no file attachments were found to test.' + lists;
  }
  if (s.tried === 0) {
    return 'PARTIAL: posts are readable; no attachment could be tested for download (see FILE and GET lines).' + lists;
  }
  if (s.worked === 0) {
    return 'PARTIAL: posts are readable; attachments could NOT be downloaded (see GET lines).' + lists;
  }
  if (s.worked < s.tried || s.listErrors > 0) {
    return 'GO, with gaps: posts are readable and ' + s.worked + ' of ' + s.tried + ' attachments downloaded.' + lists;
  }
  return 'GO: posts are readable and attachments download.';
}

// --- steps -------------------------------------------------------------------

/** Returns false only when a permission is known to be missing and Google cannot be made to ask again. */
function checkScopes_(s) {
  var missing = missingScopes_();
  var lacks = missing && missing.length ? missing.join(', ') : '';
  if (lacks) {
    log_('SCOPES MISSING: ' + lacks);
    log_('NEXT: if Google asks for permission again now, tick every box, then click Run again.');
  }
  if (ScriptApp.requireAllScopes) {
    // Not caught, on purpose. With a permission missing, this call ends the run and makes
    // Google show its permission window again; catching the error would hide that window.
    ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
    if (lacks) {
      s.scopeNote = ' CAUTION: the granted list lacks ' + lacks + ' (see SCOPES lines).';
      log_('SCOPES unclear: Google let the run continue although the granted list lacks ' + lacks);
    } else {
      log_(missing ? 'SCOPES ok: all ' + SCOPES.length + ' permissions granted'
                   : 'SCOPES ok (requireAllScopes passed; the granted list could not be read)');
    }
    return true;
  }
  if (lacks) {
    return false;
  }
  log_(missing ? 'SCOPES ok: all ' + SCOPES.length + ' permissions granted'
               : 'SCOPES not checked (this runtime cannot report them)');
  return true;
}

/** Short names of the permissions that were not granted; null when that cannot be told. */
function missingScopes_() {
  try {
    if (!ScriptApp.getAuthorizationInfo) { return null; }
    var info = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL);
    var granted = info && info.getAuthorizedScopes ? info.getAuthorizedScopes() : null;
    if (!granted) { return null; }
    var missing = [];
    for (var i = 0; i < SCOPES.length; i++) {
      if (granted.indexOf(SCOPES[i]) < 0) { missing.push(SCOPES[i].replace(/^.*\/auth\//, '')); }
    }
    // None of ours in the list: the list is not in the form we expect, so do not trust it.
    return missing.length === SCOPES.length ? null : missing;
  } catch (e) {
    log_('SCOPES could not be read: ' + err_(e));
    return null;
  }
}

function listCourses_() {
  if (typeof Classroom === 'undefined') {
    log_('CLASSES FAILED: the Classroom service is not added. Editor > Services (+) > Google Classroom API > Add.');
    return null;
  }
  var attempts = [
    { label: 'as student', args: { studentId: 'me', courseStates: ['ACTIVE'], pageSize: MAX_COURSES } },
    { label: 'any role', args: { courseStates: ['ACTIVE'], pageSize: MAX_COURSES } },
    { label: 'any role, any state', args: { pageSize: MAX_COURSES } }
  ];
  var lastError = null;
  for (var a = 0; a < attempts.length; a++) {
    try {
      var resp = Classroom.Courses.list(attempts[a].args);
      var courses = (resp && resp.courses) || [];
      log_('CLASSES ok (' + attempts[a].label + '): ' + courses.length +
        (resp && resp.nextPageToken ? ' (more exist; only the ' + MAX_COURSES + ' newest are read)' : ''));
      if (courses.length > 0 || a === attempts.length - 1) {
        return courses;
      }
    } catch (e) {
      lastError = e;
      log_('CLASSES FAILED (' + attempts[a].label + '): ' + err_(e) + hint_(err_(e)));
    }
  }
  return lastError ? null : [];
}

function readCourse_(course, n, s) {
  log_('CLASS ' + n + ' "' + clip_(course.name, 60) + '" id=' + course.id +
    ' state=' + course.courseState + ' owner=' + course.ownerId);
  var kinds = [
    { key: 'announcement', field: 'announcements',
      list: function (id, args) { return Classroom.Courses.Announcements.list(id, args); } },
    { key: 'material', field: 'courseWorkMaterial',
      list: function (id, args) { return Classroom.Courses.CourseWorkMaterials.list(id, args); } },
    { key: 'coursework', field: 'courseWork',
      list: function (id, args) { return Classroom.Courses.CourseWork.list(id, args); } }
  ];
  for (var k = 0; k < kinds.length; k++) {
    var kind = kinds[k];
    var items;
    try {
      var resp = kind.list(course.id, { pageSize: MAX_POSTS, orderBy: 'updateTime desc' });
      items = (resp && resp[kind.field]) || [];
      s.listOk++;
      log_('LIST ' + kind.key + ' ok: ' + items.length + (resp && resp.nextPageToken ? ' (more exist)' : ''));
    } catch (e) {
      s.listErrors++;
      log_('LIST ' + kind.key + ' FAILED: ' + err_(e) + hint_(err_(e)));
      continue;
    }
    s.posts[kind.key] += items.length;
    for (var i = 0; i < items.length; i++) {
      readPost_(kind.key, items[i], s);
    }
  }
}

function readPost_(kindKey, post, s) {
  var text = kindKey === 'announcement'
    ? (post.text || '')
    : [post.title || '', post.description || ''].join(' - ');
  var materials = post.materials || [];
  var fileCount = 0;
  var attachLines = [];
  for (var m = 0; m < materials.length; m++) {
    var mat = materials[m];
    if (mat.driveFile && mat.driveFile.driveFile) {
      var f = mat.driveFile.driveFile;
      fileCount++;
      bump_(s.kinds, 'driveFile');
      s.files.push({ id: f.id, title: f.title || '', updated: post.updateTime || '' });
      attachLines.push('  ATTACH file "' + clip_(f.title, 70) + '" id=' + f.id);
    } else if (mat.link) {
      bump_(s.kinds, 'link');
      attachLines.push('  ATTACH link "' + clip_(mat.link.title, 70) + '" host=' + host_(mat.link.url));
    } else if (mat.form) {
      bump_(s.kinds, 'form');
      attachLines.push('  ATTACH form "' + clip_(mat.form.title, 70) + '"');
    } else if (mat.youtubeVideo) {
      bump_(s.kinds, 'youtubeVideo');
      attachLines.push('  ATTACH video "' + clip_(mat.youtubeVideo.title, 70) + '"');
    } else {
      bump_(s.kinds, 'other');
      attachLines.push('  ATTACH other (' + Object.keys(mat).join(',') + ')');
    }
  }
  if (fileCount > 0) {
    s.withFiles++;
    if (text.replace(/\s+/g, ' ').length < 40) { s.filesLittleText++; }
  }
  bump_(s.posters, post.creatorUserId || 'unknown');

  var line = 'POST ' + kindKey + ' id=' + post.id +
    ' created=' + stamp_(post.creationTime) + ' updated=' + stamp_(post.updateTime) +
    ' by=' + (post.creatorUserId || '?') + ' state=' + (post.state || '?') +
    ' chars=' + text.length + ' attachments=' + materials.length;
  if (post.dueDate) {
    line += ' due=' + post.dueDate.year + '-' + post.dueDate.month + '-' + post.dueDate.day + ' (UTC)';
  }
  if (SHOW_TEXT) { line += ' | ' + clip_(text, 60); }

  // Keep the report short enough to copy: past the limit, posts are counted but not printed.
  if (s.detailFull || s.detailLines + 1 + attachLines.length > MAX_DETAIL_LINES) {
    s.detailFull = true;
    s.detailHidden++;
    return;
  }
  s.detailLines += 1 + attachLines.length;
  log_(line);
  for (var a = 0; a < attachLines.length; a++) { log_(attachLines[a]); }
}

function checkFiles_(s) {
  // Newest first, each file once.
  s.files.sort(function (a, b) { return a.updated < b.updated ? 1 : (a.updated > b.updated ? -1 : 0); });
  var seen = {};
  var unique = [];
  for (var i = 0; i < s.files.length; i++) {
    if (!seen[s.files[i].id]) { seen[s.files[i].id] = true; unique.push(s.files[i]); }
  }
  s.files = unique;

  // Only files that can be fetched compete for the download slots.
  var checked = [];
  for (var c = 0; c < unique.length && c < MAX_FILES_CHECKED; c++) {
    var meta = fileDetails_(unique[c].id);
    if (!meta) { continue; }
    bump_(s.mimes, meta.mimeType || 'unknown');
    if (how_(meta)) {
      checked.push(meta);
    } else {
      log_('GET "' + clip_(meta.name, 50) + '" skipped: a ' + String(meta.mimeType).substring(NATIVE.length) +
        ' is not a downloadable file');
    }
  }

  // Download one of each type first, then fill up to the limit.
  var chosen = [];
  var typeTaken = {};
  for (var p = 0; p < checked.length && chosen.length < MAX_FILES_DOWNLOADED; p++) {
    if (!typeTaken[checked[p].mimeType]) { typeTaken[checked[p].mimeType] = true; chosen.push(checked[p]); }
  }
  for (var q = 0; q < checked.length && chosen.length < MAX_FILES_DOWNLOADED; q++) {
    if (chosen.indexOf(checked[q]) < 0) { chosen.push(checked[q]); }
  }
  for (var d = 0; d < chosen.length; d++) {
    download_(chosen[d], s);
  }
}

/** 'export' for Google Docs, Sheets, Slides and Drawings; 'download' for ordinary files; '' when neither works. */
function how_(meta) {
  var type = String(meta.mimeType || '');
  if (type.indexOf(NATIVE) !== 0) { return 'download'; }
  return EXPORTABLE.indexOf(type.substring(NATIVE.length)) >= 0 ? 'export' : '';
}

function fileDetails_(id) {
  var fields = 'id,name,mimeType,size,modifiedTime,md5Checksum,capabilities(canDownload),shortcutDetails(targetId,targetMimeType)';
  var meta = null;
  for (var hop = 0; hop < 2; hop++) {
    var resp;
    var code;
    try {
      resp = driveGet_(encodeURIComponent(id) + '?supportsAllDrives=true&fields=' + encodeURIComponent(fields), null);
      code = resp.getResponseCode();
      if (code === 200) { meta = JSON.parse(resp.getContentText()); }
    } catch (e) {
      log_('FILE id=' + id + ' FAILED: ' + err_(e) + hint_(err_(e)));
      return null;
    }
    if (code !== 200) {
      log_('FILE id=' + id + ' http=' + code + ' ' + apiError_(resp));
      return null;
    }
    if (meta.mimeType === NATIVE + 'shortcut' && meta.shortcutDetails && meta.shortcutDetails.targetId && hop === 0) {
      id = meta.shortcutDetails.targetId;   // follow a shortcut once
      continue;
    }
    break;
  }
  var canDownload = meta.capabilities ? meta.capabilities.canDownload : '?';
  log_('FILE "' + clip_(meta.name, 70) + '" type=' + meta.mimeType + ' size=' + (meta.size || '?') +
    ' modified=' + stamp_(meta.modifiedTime) + ' canDownload=' + canDownload);
  return meta;
}

function download_(meta, s) {
  var path;
  var headers = null;
  var how;
  if (how_(meta) === 'export') {
    path = encodeURIComponent(meta.id) + '/export?mimeType=' + encodeURIComponent('application/pdf');
    how = 'export to PDF';
  } else {
    path = encodeURIComponent(meta.id) + '?alt=media&supportsAllDrives=true';
    how = 'download';
    if (Number(meta.size || 0) > MAX_DOWNLOAD_BYTES) {
      headers = { Range: 'bytes=0-1048575' };
      how = 'download, first megabyte only';
    }
  }
  s.tried++;
  var resp;
  try {
    resp = driveGet_(path, headers);
  } catch (e) {
    log_('GET "' + clip_(meta.name, 50) + '" (' + how + ') FAILED: ' + err_(e) + hint_(err_(e)));
    return;
  }
  var code = resp.getResponseCode();
  if (code === 200 || code === 206) {
    s.worked++;
    log_('GET "' + clip_(meta.name, 50) + '" (' + how + ') http=' + code +
      ' bytes=' + resp.getContent().length + ' as=' + (header_(resp, 'content-type') || '?'));
  } else {
    log_('GET "' + clip_(meta.name, 50) + '" (' + how + ') http=' + code + ' ' + apiError_(resp));
  }
}

function finish_(s, verdict) {
  log_('SUMMARY classes=' + s.classes + ' announcements=' + s.posts.announcement +
    ' materials=' + s.posts.material + ' coursework=' + s.posts.coursework +
    ' listsOk=' + s.listOk + ' listErrors=' + s.listErrors);
  log_('SUMMARY posts with file attachments=' + s.withFiles +
    ', of those with little or no text=' + s.filesLittleText);
  log_('SUMMARY attachment kinds: ' + pairs_(s.kinds));
  log_('SUMMARY file types: ' + pairs_(s.mimes));
  log_('SUMMARY posters: ' + pairs_(s.posters));
  log_('SUMMARY downloads tried=' + s.tried + ' worked=' + s.worked);
  if (s.detailHidden > 0) {
    log_('SUMMARY posts counted but not printed=' + s.detailHidden + ' (limit of ' + MAX_DETAIL_LINES + ' detail lines)');
  }
  log_('SUMMARY report lines above this one=' + LOGGED);
  log_('RESULT ' + verdict);
  log_('----- to here -----');
  return verdict;
}

// --- helpers -----------------------------------------------------------------

function driveGet_(path, extraHeaders) {
  var headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  if (extraHeaders) {
    for (var name in extraHeaders) { headers[name] = extraHeaders[name]; }
  }
  return UrlFetchApp.fetch(DRIVE + path, { method: 'get', headers: headers, muteHttpExceptions: true });
}

/** Response header by name, whatever its capitalisation. */
function header_(resp, lowerName) {
  var all = resp.getHeaders() || {};
  for (var key in all) {
    if (String(key).toLowerCase() === lowerName) { return all[key]; }
  }
  return '';
}

function apiError_(resp) {
  try {
    var body = JSON.parse(resp.getContentText());
    var e = body && body.error;
    if (!e) { return ''; }
    var reason = (e.errors && e.errors[0] && e.errors[0].reason) || e.status || '';
    return 'reason=' + reason + ' message=' + clip_(e.message, 160) + hint_(reason + ' ' + e.message);
  } catch (x) {
    return 'body=' + clip_(resp.getContentText(), 120);
  }
}

/** What to do about the two setup mistakes Google reports in its own words. */
function hint_(text) {
  if (/accessNotConfigured|SERVICE_DISABLED|has not been used in project/i.test(text)) {
    return ' HINT: this API is not switched on for the script. Editor > Services (+), add it, wait two minutes, run again.';
  }
  if (/ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes|do not have permission to call/i.test(text)) {
    return ' HINT: a permission is missing (see SCOPES line).';
  }
  return '';
}

function err_(e) {
  var m = (e && e.message) ? String(e.message) : String(e);
  return m.replace(/\s+/g, ' ').substring(0, 300);
}

function clip_(text, max) {
  var t = String(text === undefined || text === null ? '' : text).replace(/\s+/g, ' ').replace(/^ | $/g, '');
  return t.length > max ? t.substring(0, max) + '...' : t;
}

function stamp_(iso) {
  return iso ? String(iso).substring(0, 16) : '?';
}

function host_(url) {
  var m = /^https?:\/\/([^\/?#]+)/.exec(String(url || ''));
  return m ? m[1] : '?';
}

function bump_(map, key) {
  map[key] = (map[key] || 0) + 1;
}

function pairs_(map) {
  var out = [];
  for (var key in map) { out.push(key + '=' + map[key]); }
  return out.length ? out.join(', ') : 'none';
}

function log_(line) {
  LOGGED++;
  console.log(line);
}
