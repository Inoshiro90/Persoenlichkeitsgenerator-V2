import { catchGlobalErrors, report } from './core/log.js';
import { db } from './infrastructure/db.js';
import { startErrorLog } from './infrastructure/error-log.js';
import { startOffline } from './infrastructure/offline.js';
import { mountShell } from './ui/shell.js';

catchGlobalErrors();
startErrorLog();
mountShell(document.getElementById('app'));
db.open().catch(error => report(error, error.key));   // die Oberfläche läuft auch ohne Datenbank
startOffline();
