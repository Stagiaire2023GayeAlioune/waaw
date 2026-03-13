// Liste des indicatifs pays pour les formulaires client/fournisseur
const PHONE_COUNTRIES = [
    { code: "SN", name: "Sénégal", dial: "+221" },
    { code: "FR", name: "France", dial: "+33" },
    { code: "CI", name: "Côte d'Ivoire", dial: "+225" },
    { code: "ML", name: "Mali", dial: "+223" },
    { code: "BF", name: "Burkina Faso", dial: "+226" },
    { code: "GN", name: "Guinée", dial: "+224" },
    { code: "TG", name: "Togo", dial: "+228" },
    { code: "BJ", name: "Bénin", dial: "+229" },
    { code: "NE", name: "Niger", dial: "+227" },
    { code: "CM", name: "Cameroun", dial: "+237" },
    { code: "GA", name: "Gabon", dial: "+241" },
    { code: "CD", name: "Congo (RDC)", dial: "+243" },
    { code: "MA", name: "Maroc", dial: "+212" },
    { code: "DZ", name: "Algérie", dial: "+213" },
    { code: "TN", name: "Tunisie", dial: "+216" },
    { code: "MR", name: "Mauritanie", dial: "+222" },
    { code: "CA", name: "Canada", dial: "+1" },
    { code: "US", name: "États-Unis", dial: "+1" },
    { code: "BE", name: "Belgique", dial: "+32" },
    { code: "CH", name: "Suisse", dial: "+41" },
    { code: "GB", name: "Royaume-Uni", dial: "+44" },
    { code: "DE", name: "Allemagne", dial: "+49" },
    { code: "ES", name: "Espagne", dial: "+34" },
    { code: "IT", name: "Italie", dial: "+39" },
    { code: "PT", name: "Portugal", dial: "+351" },
    { code: "AE", name: "Émirats Arabes Unis", dial: "+971" },
    { code: "SA", name: "Arabie Saoudite", dial: "+966" },
];

function buildPhoneCountrySelect(id, defaultDial) {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = PHONE_COUNTRIES.map(c =>
        `<option value="${c.dial}" ${c.dial === (defaultDial || '+221') ? 'selected' : ''}>${c.dial} ${c.name}</option>`
    ).join('');
}

function getFullPhone(countrySelectId, phoneInputId) {
    const dial = (document.getElementById(countrySelectId)?.value || '+221').replace('+', '');
    const raw = (document.getElementById(phoneInputId)?.value || '').replace(/\D/g, '');
    return raw ? dial + raw : '';
}

function setPhoneFromStored(storeValue, countrySelectId, phoneInputId) {
    const sel = document.getElementById(countrySelectId);
    const inp = document.getElementById(phoneInputId);
    if (!sel || !inp) return;
    const v = (storeValue || '').trim();
    if (!v) {
        inp.value = '';
        return;
    }
    const digits = v.replace(/\D/g, '');
    let found = null;
    for (const c of PHONE_COUNTRIES) {
        const d = c.dial.replace('+', '');
        if (digits.startsWith(d)) {
            found = c;
            break;
        }
    }
    if (found) {
        sel.value = found.dial;
        inp.value = digits.substring(found.dial.replace('+', '').length).replace(/(\d{2})(?=\d)/g, '$1 ');
    } else {
        inp.value = v;
    }
}
