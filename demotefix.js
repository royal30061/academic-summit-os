/* Academic Summit - demotefix.js v1: Demote goes through the server.
   The inline adminDemote() wrote profiles.role from the phone; the database refuses
   direct role writes. sql/22_admin_demote.sql adds admin_demote_lecturer(p_email).
   Load LAST. Undo = remove the <script> tag. */
(function () {
  'use strict';
  if (window.__asDemoteFix) return; window.__asDemoteFix = '1';
  window.adminDemote = async function (lecEmail) {
    if (!confirm('Demote ' + lecEmail + ' back to student?')) return;
    var r;
    try { r = await sb.rpc('admin_demote_lecturer', { p_email: lecEmail }); }
    catch (e) { return showToast('Could not reach the server. Check your network and try again.', 'error'); }
    if (r && r.error) return showToast(r.error.message, 'error');
    showToast('Demoted ' + lecEmail + ' - back to a student account');
    if (typeof adminLoadLecturers === 'function') adminLoadLecturers();
  };
})();
