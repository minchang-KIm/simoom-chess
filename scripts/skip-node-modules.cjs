// electron-builder "beforeBuild" hook.
// Returning false tells the packager that node_modules are handled elsewhere: the desktop package is fully bundled
// (desktop/app/main.cjs), so nothing from the repository's node_modules may be copied into the app archive.
module.exports = async () => false;
