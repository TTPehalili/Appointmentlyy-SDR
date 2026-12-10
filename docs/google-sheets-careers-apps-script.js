/**
 * Appointmentlyy Careers -> Google Sheets + Google Drive CV Sync
 *
 * SETUP (takes 2 minutes):
 * 1. Create a new Google Sheet (e.g. "Appointmentlyy US Real Estate SDR Applicants").
 * 2. Click Extensions -> Apps Script.
 * 3. Delete any default code and paste this entire script, then click Save.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *    - Description: "Careers Form Sync"
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Click Deploy, authorize Google Sheets + Google Drive permissions, and copy the Web App URL.
 * 6. Add this environment variable to Vercel & .env.local:
 *    GOOGLE_SHEETS_CAREERS_WEBHOOK_URL="https://script.google.com/macros/s/YOUR_DEPLOY_ID/exec"
 */

var SHEET_NAME = 'US Real Estate SDR Applicants';
var DRIVE_FOLDER_NAME = 'Appointmentlyy SDR Resumes';

var HEADERS = [
  'Submitted At',
  'Role',
  'Full Name',
  'Email',
  'Phone / WhatsApp',
  'Region',
  'Complete Address',
  'LinkedIn URL',
  'Years Experience',
  'US Night Shift Ready',
  'Expected Monthly Rate',
  'Availability',
  'Uploaded CV (Google Drive)',
  'Resume / CV Link',
  'Voice Intro Link',
  'Quick Flex / Note',
  'Source',
];

function getOrCreateSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getOrCreateResumeFolder_() {
  var folders = DriveApp.getFoldersByName(DRIVE_FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(DRIVE_FOLDER_NAME);
}

function saveCvToDrive_(cvFile, applicantName) {
  if (!cvFile || !cvFile.base64) return '';
  var bytes = Utilities.base64Decode(cvFile.base64);
  var safeName = (applicantName || 'Applicant').replace(/[^a-zA-Z0-9_-]/g, '_');
  var fileName = safeName + '_' + (cvFile.name || 'Resume.pdf');
  var blob = Utilities.newBlob(bytes, cvFile.mimeType || 'application/pdf', fileName);
  var folder = getOrCreateResumeFolder_();
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var sheet = getOrCreateSheet_();
    var cvDriveUrl = '';

    if (data.cvFile && data.cvFile.base64) {
      cvDriveUrl = saveCvToDrive_(data.cvFile, data.fullName);
    }

    sheet.appendRow([
      data.submittedAt || new Date().toISOString(),
      data.role || 'US Real Estate SDR (100% Remote)',
      data.fullName || '',
      data.email || '',
      data.phone || '',
      data.locationRegion || '',
      data.address || '',
      data.linkedinUrl || '',
      data.yearsExperience || '',
      data.nightShiftReady || '',
      data.expectedRate || '',
      data.availability || '',
      cvDriveUrl,
      data.resumeLink || '',
      data.voiceIntroLink || '',
      data.pitchNote || '',
      data.source || 'careers.appointmentlyy.com',
    ]);

    return ContentService.createTextOutput(
      JSON.stringify({ success: true, cvDriveUrl: cvDriveUrl })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ success: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
