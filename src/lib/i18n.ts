import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { additionalSinhala } from './si-extra'
import { tamil } from './ta'

const si: Record<string, string> = {
  'Overview':'දළ විශ්ලේෂණය', 'Live Queue':'සජීවී පෝලිම', 'Queue History':'පෝලිම් ඉතිහාසය', 'Queue Operations':'පෝලිම් මෙහෙයුම්',
  'Walk-in Tokens':'පැමිණෙන අයගේ ටෝකන', 'Missed Tokens':'මඟ හැරුණු ටෝකන', 'My Counter':'මගේ කවුන්ටරය',
  'Facility Settings':'ආයතන සැකසුම්', 'Research Lab':'පර්යේෂණාගාරය', 'Public Display':'පොදු තිරය', 'Customer App':'පාරිභෝගික යෙදුම',
  'Help':'උදව්', 'Sign out':'ඉවත් වන්න', 'Sign in':'පිවිසෙන්න', 'Home':'මුල් පිටුව', 'My Tokens':'මගේ ටෝකන',
  'Notifications':'දැනුම්දීම්', 'Settings':'සැකසුම්', 'Administration':'පරිපාලනය', 'Live updates':'සජීවී යාවත්කාලීන',
  'Workspace':'වැඩබිම', 'Operator':'ක්‍රියාකරු', 'Demo workspace':'ආදර්ශ වැඩබිම', 'Offline':'අන්තර්ජාල සම්බන්ධතාව නැත',
  'Reconnecting':'නැවත සම්බන්ධ වෙමින්', 'Polling':'වරින් වර යාවත්කාලීන', 'Loading…':'පූරණය වෙමින්…', 'Retry':'යළි උත්සාහ කරන්න',
  'Continue':'ඉදිරියට', 'Cancel':'අවලංගු කරන්න', 'Confirm':'තහවුරු කරන්න', 'Back':'ආපසු', 'Search tokens':'ටෝකන සොයන්න',
  'Waiting':'රැඳී සිටී', 'Called':'කැඳවා ඇත', 'In service':'සේවය ලබමින්', 'Completed':'සම්පූර්ණයි', 'Missed':'මඟ හැරී ඇත',
  'Cancelled':'අවලංගුයි', 'Rejoined':'නැවත පෝලිමට ඇතුළත් කර ඇත', 'Open':'විවෘතයි', 'Paused':'තාවකාලිකව නවතා ඇත',
  'Draining':'පවතින ටෝකනවලට සේවය කරයි', 'Closed':'වසා ඇත', 'Digital':'ඩිජිටල්', 'Walk-in':'පැමිණ ලබාගත්',
  'Now serving':'දැනට සේවය ලබන අංකය', 'People ahead':'ඉදිරියෙන් සිටින පුද්ගලයින්', 'Ahead':'ඉදිරියෙන්',
  'Estimated wait':'ඇස්තමේන්තුගත රැඳී සිටීම', 'Estimate unavailable.':'ඇස්තමේන්තුව තවම ලබා දිය නොහැක.',
  'Waiting for customer check-in.':'පාරිභෝගිකයා කවුන්ටරයට පැමිණෙන තුරු රැඳී සිටී.',
  'Taking longer than estimated.':'ඇස්තමේන්තුවට වඩා වැඩි කාලයක් ගත වෙමින් ඇත.',
  'Your turn is approaching. Please get ready.':'ඔබේ වාරය ළඟයි. කරුණාකර සූදානම් වන්න.',
  "You're next.":'ඊළඟ වාරය ඔබේ.',
  'Your turn is now! Please proceed to {{counter}}.':'දැන් ඔබේ වාරයයි! කරුණාකර {{counter}} වෙත යන්න.',
  'Your turn was missed. Please contact counter staff to rejoin the queue.':'ඔබේ වාරය මඟ හැරී ඇත. නැවත පෝලිමට එක් වීමට කවුන්ටරයේ නිලධාරියෙකු අමතන්න.',
  'Queue paused':'පෝලිම තාවකාලිකව නවතා ඇත', 'Queue draining':'නව ටෝකන නිකුත් කිරීම නවතා ඇත', 'Queue closed':'පෝලිම වසා ඇත',
  'Token issued':'ටෝකනය නිකුත් කර ඇත', 'Service completed':'සේවය අවසන්', 'Last updated':'අවසන් යාවත්කාලීනය',
  'Join Queue':'පෝලිමට එක්වන්න', 'Get Started':'ආරම්භ කරන්න', 'Get My Token':'මගේ ටෝකනය ලබාගන්න',
  'Track My Queue':'මගේ පෝලිම නිරීක්ෂණය කරන්න', 'Cancel My Token':'මගේ ටෝකනය අවලංගු කරන්න',
  'Choose a facility':'ආයතනයක් තෝරන්න', 'Choose a service':'සේවාවක් තෝරන්න',
  'Spend less time in line.':'පෝලිමේ ගත කරන කාලය අඩු කරගන්න.',
  'Get a digital ticket and follow your place in the queue from your phone.':'ඩිජිටල් ටෝකනයක් ලබාගෙන දුරකථනයෙන් පෝලිමේ ඔබේ ස්ථානය බලන්න.',
  'Scan the service QR code or choose a facility to get started.':'ආරම්භ කිරීමට සේවාවේ QR කේතය පරිලෝකනය කරන්න හෝ ආයතනයක් තෝරන්න.',
  'Review your queue':'පෝලිමේ විස්තර බලන්න', 'Your digital ticket':'ඔබේ ඩිජිටල් ටිකට්පත',
  'No tokens yet':'තවම ටෝකන නැත', 'No notifications yet':'තවම දැනුම්දීම් නැත', 'Your queue status will appear here.':'ඔබේ පෝලිම් තත්ත්වය මෙහි දිස්වනු ඇත.',
  'This service is not issuing new tokens.':'මෙම සේවාව නව ටෝකන නිකුත් නොකරයි.',
  'This estimate may change as the queue moves.':'පෝලිම ඉදිරියට යන විට මෙම ඇස්තමේන්තුව වෙනස් විය හැක.',
  'Please arrive when called. If you miss your turn, speak to counter staff to rejoin.':'ඔබේ අංකය කැඳවූ විට කවුන්ටරයට යන්න. වාරය මඟ හැරුණහොත් නැවත පෝලිමට එක් වීමට නිලධාරියෙකු අමතන්න.',
  'Cancel this token?':'මෙම ටෝකනය අවලංගු කරන්නද?', 'Your place in this queue will be released.':'මෙම පෝලිමේ ඔබේ ස්ථානය ඉවත් කරනු ඇත.',
  'Sound alerts':'ශබ්ද දැනුම්දීම්', 'Install QueueFlow':'QueueFlow ස්ථාපනය කරන්න',
  'Waiting customers':'රැඳී සිටින පාරිභෝගිකයින්', 'Completed today':'අද සම්පූර්ණ කළ', 'Missed calls':'මඟ හැරුණු කැඳවීම්',
  'Avg. service time':'සාමාන්‍ය සේවා කාලය', 'Counter status':'කවුන්ටර තත්ත්වය', 'Queue activity':'පෝලිම් ක්‍රියාකාරකම්',
  'Today’s service activity':'අද දින සේවා ක්‍රියාකාරකම්', 'Ordered waiting list':'පෝලිමේ රැඳී සිටින අය',
  'Call Next':'ඊළඟ අංකය කැඳවන්න', 'Start Service':'සේවාව ආරම්භ කරන්න', 'Complete Service':'සේවාව අවසන් කරන්න',
  'Mark as Missed':'මඟ හැරුණු ලෙස සලකුණු කරන්න', 'Issue Walk-in Token':'පැමිණෙන අයෙකුට ටෝකනයක් නිකුත් කරන්න',
  'Rejoin Token':'ටෝකනය නැවත පෝලිමට එක් කරන්න', 'Pause Queue':'පෝලිම තාවකාලිකව නවත්වන්න',
  'Resume Queue':'පෝලිම නැවත ආරම්භ කරන්න', 'Stop Token Issuance':'ටෝකන නිකුත් කිරීම නවත්වන්න',
  'Close Counter':'කවුන්ටරය වසන්න', 'Print Token':'ටෝකනය මුද්‍රණය කරන්න', 'Print':'මුද්‍රණය කරන්න',
  'No active token':'සක්‍රිය ටෝකන නැත', 'Counter idle':'කවුන්ටරය නිදහස්', 'No waiting tokens':'රැඳී සිටින ටෝකන නැත',
  'Token':'ටෝකනය', 'Source':'මූලාශ්‍රය', 'Issued':'නිකුත් කළ වේලාව', 'Status':'තත්ත්වය', 'Actions':'ක්‍රියා', 'View all':'සියල්ල බලන්න',
  'Email':'විද්‍යුත් තැපෑල', 'Password':'මුරපදය', 'Show password':'මුරපදය පෙන්වන්න',
  'Sign in to QueueFlow':'QueueFlow වෙත පිවිසෙන්න', 'Forgot password?':'මුරපදය අමතකද?',
  'Please proceed to the counter when your number appears.':'ඔබේ අංකය දිස්වන විට කරුණාකර කවුන්ටරය වෙත යන්න.',
  'Full screen':'සම්පූර්ණ තිරය', 'Service unavailable':'සේවාව ලබා ගත නොහැක', 'Toggle navigation':'සංචාලනය පෙන්වන්න හෝ සඟවන්න',
  'Facility':'ආයතනය', 'Service':'සේවාව', 'Counter':'කවුන්ටරය', 'Today':'අද', 'Minutes':'මිනිත්තු',
  'Online':'මාර්ගගත', 'Copy URL':'සබැඳිය පිටපත් කරන්න', 'Download QR':'QR බාගන්න', 'Print poster':'පෝස්ටරය මුද්‍රණය කරන්න',
  'Scan to join the queue':'පෝලිමට එක් වීමට පරිලෝකනය කරන්න', 'Reports':'වාර්තා', 'Staff assignments':'කාර්ය මණ්ඩල පැවරුම්',
  'Audit log':'විගණන සටහන', 'Save settings':'සැකසුම් සුරකින්න', 'Save':'සුරකින්න', 'Evaluation pending.':'ඇගයීම තවම සිදු කර නැත.',
}
void i18n.use(initReactI18next).init({
  resources: { en: { translation: {} }, si: { translation: { ...additionalSinhala, ...si } }, ta: { translation: tamil } },
  lng: ['si','ta'].includes(localStorage.getItem('queueflow-language') ?? '') ? localStorage.getItem('queueflow-language')! : 'en',
  fallbackLng: 'en', keySeparator: false, nsSeparator: false,
  interpolation: { escapeValue: false },
})
i18n.on('languageChanged', language => {
  document.documentElement.lang = language
  localStorage.setItem('queueflow-language', language)
})
document.documentElement.lang = i18n.language || 'en'
export default i18n

