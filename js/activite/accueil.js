var droitAjout = $("#droitAjout").val();
var droitEdit = $("#droitEdit").val();
var droitSupp = $("#droitSup").val();
const today = new Date();
const yyyy = today.getFullYear();
var role = null;
let typeValeur = "float"; // ou "int"
let tailleValeur = 2;

let percent = 0;
let interval;
let estimationMs = 4000; // temps estimé (ex. : 4 secondes = 4000 ms)

document.getElementById('Datedebut').value = `${yyyy}-01-01`;
document.getElementById('DateFin').value = `${yyyy}-12-31`;

document.getElementById('DatedebutH').value = `${yyyy}-01-01`;
document.getElementById('DateFinH').value = `${yyyy}-12-31`;

const now = new Date();
const year = now.getFullYear();
const month = String(now.getMonth() + 1).padStart(2, '0'); // mois commence à 0
const day = String(now.getDate()).padStart(2, '0');
const defaultDateTime = `${year}-${month}-${day}T00:00`;

$('#debutVenteReel').val(defaultDateTime);
$('#findVenteReel').val(defaultDateTime);

$('#debutDetailVenteReel').val(defaultDateTime);
$('#findDetailVenteReel').val(defaultDateTime);

$('#debutCaisseNet').val(defaultDateTime);
$('#finCaisseNet').val(defaultDateTime);

$('#debutMarge').val(defaultDateTime);
$('#finMarge').val(defaultDateTime);

$('.selectChoix').select2();
var productPrice = document.getElementById('productPrice');
var barCode = document.getElementById('productBarcode');
var poids = document.getElementById('productWeight');
var montantVerse_ = document.getElementById('montant_a_verser');
formatChiffreInputAvecSepMilier(productPrice, 2);
formatChiffreInputAvecSepMilier(poids, 2);
//formatChiffreInputAvecSepMilier(montantVerse_);
formatChiffreInput(barCode);

$("#reference").keyup(function () {
    this.value = this.value.toUpperCase();
})
$('.input_focus').on('change keyup', function () {
    $(this).siblings('span.erreur').css('display', 'none');
});

$("#pills-RapportClient-tab").click(function () {
    chargerTableRapportClient();
});
$("#pills-RapportFournisseur-tab").click(function () {
    chargerTableRapportFournisseur();
});
let todayP = new Date().toISOString().split('T')[0];
$('#dateDebutP').val(todayP);
$('#dateFinP').val(todayP);

$('#inventaireTable').DataTable({
    destroy: true, // nécessaire si on recharge
    paging: false,
    searching: false,
    ordering: false,
    info: false,
    dom: 'Bfrtip',
    buttons: [
        { extend: 'excelHtml5', text: '📊 Export Excel' },
        { extend: 'pdfHtml5', text: '📄 Export PDF', orientation: 'landscape', pageSize: 'A4' }
    ]
});

$('#chkPrixAchat').on('change', function () {
    if (this.checked) {
        $('#chkPrixVente').prop('checked', false);
    }
    chargerInventaire();
});

$('#chkPrixVente').on('change', function () {
    if (this.checked) {
        $('#chkPrixAchat').prop('checked', false);
    }
    chargerInventaire();
});

var montant = document.getElementById('montant');
formatChiffreInputAvecSepMilier(montant, 2);
if (droitAjout == "1") {
    document.getElementById('AjourDepense').disabled = false;
    document.getElementById('SaveCat').disabled = false;
    document.getElementById('AjourClient').disabled = false;
    document.getElementById('AjourFournisseur').disabled = false;
    document.getElementById('AjourProduit').disabled = false;
} else {
    document.getElementById('AjourDepense').disabled = true;
    document.getElementById('SaveCat').disabled = true;
    document.getElementById('AjourClient').disabled = true;
    document.getElementById('AjourFournisseur').disabled = true;
    document.getElementById('AjourProduit').disabled = true;
}
chargerDetailActivite();
function getQueryParam(name) {
    const urlParams = new URLSearchParams(window.location.search);
    return urlParams.get(name);
}
function chargerDetailActivite() {
    const act = getQueryParam("Act");
    $.ajax({
        url: '/CRUD/DetailActivite',
        method: 'GET',
        data: {
            Act: act
        },
        success: function (data) {
            if (data.success === false) {
                alert(data.message);
                return;
            }

            afficherDetails(data.activite);
            afficherModules(data.modules);
        },
        error: function () {
            alert("Erreur lors du chargement des données");
        }
    });
}




const tbody = document.getElementById('pendingOrdersBody');
const filterInput = document.getElementById('clientFilter');
const btnReload = document.getElementById('reloadPending');

const fmtCFA = n => Number(n || 0).toLocaleString('fr-FR') + '';
const fmtCFA_noDev = n => Number(n || 0).toLocaleString('fr-FR');
const escapeHtml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

// Récupère idAct depuis l’URL /Home/Boutique/{idAct} (fallback: data-attr ou 0)
function getIdActFromUrl() {
    const path = window.location.pathname.replace(/\/+$/, '');
    const last = path.split('/').pop();
    return /^\d+$/.test(last) ? Number(last) : 0;
}
const idAct = getIdActFromUrl();

let rowsCache = []; // conserve la liste brute pour filtrage

async function loadPending() {
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-4">Chargement…</td></tr>`;
    try {
        const res = await fetch(`/CRUD/GetPendingOrders?idAct=${encodeURIComponent(idAct)}`, { credentials: 'same-origin' });
        const json = await res.json();
        rowsCache = (json && json.success && Array.isArray(json.data)) ? json.data : [];
        renderTable();
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-4">Erreur de chargement.</td></tr>`;
    }
}

function renderTable() {
    const q = (filterInput.value || '').toLowerCase().trim();
    const arr = rowsCache.filter(r => !q || (r.clientName || '').toLowerCase().includes(q));
    if (arr.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted py-4">Aucune vente en cours.</td></tr>`;
        return;
    }
    tbody.innerHTML = arr.map(r => `
      <tr>
        <td>${escapeHtml(r.orderNumber)}</td>
        <td>${escapeHtml(r.clientName)}</td>
        <td>${escapeHtml(r.phone || '')}</td>
        <td class="text-end">${fmtCFA(r.amount)}</td>
        <td>${escapeHtml(r.date)}</td>
        <td style='text-align:center'>
          <button class="btn btn-sm btn-primary" data-order="${r.orderNumber}" data-action="view">
            <i class="fa fa-eye"></i>
          </button>
        </td>
      </tr>
    `).join('');
}

filterInput.addEventListener('input', renderTable);
if (btnReload) btnReload.addEventListener('click', loadPending);

// Rafraîchir la liste des commandes au retour sur la page (ex. après Sale)
function refreshPendingIfVisible() {
    const modal = document.getElementById('CommandeModal');
    if (modal && modal.style.display === 'block' && tbody) {
        loadPending();
    }
}
window.addEventListener('pageshow', function (e) {
    if (e.persisted) refreshPendingIfVisible();
});
document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') refreshPendingIfVisible();
});

// Délégation pour le bouton Visualiser
tbody.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action="view"]');
    if (!btn) return;
    //const orderId = Number(btn.getAttribute('data-order'));
    const orderId = btn.getAttribute('data-order');
    openOrderModal(orderId);
});


/* =========================
           SCANNER STATE
        ========================= */
let html5QrCode = null;
let isScanning = false;
let scanLocked = false;

/* =========================
   OPEN SCANNER
========================= */
function openScanner() {
    scanLocked = false;

    document.getElementById('scannerOverlay').classList.add('active');
    document.getElementById('loading').classList.add('show');

    setTimeout(startScanner, 300);
}
/* =========================
           START SCANNER
        ========================= */
function startScanner() {
    if (isScanning) return;

    html5QrCode = new Html5Qrcode("reader");

    html5QrCode.start(
        { facingMode: "environment" },
        {
            fps: 12,
            qrbox: { width: 260, height: 180 },
            formatsToSupport: [
                Html5QrcodeSupportedFormats.EAN_13,
                Html5QrcodeSupportedFormats.EAN_8,
                Html5QrcodeSupportedFormats.UPC_A,
                Html5QrcodeSupportedFormats.CODE_128
            ]
        },
        onScanSuccess,
        () => { }
    ).then(() => {
        document.getElementById('loading').classList.remove('show');
        isScanning = true;
    }).catch(err => {
        alert("Erreur caméra : " + err);
        closeScanner();
    });
}

/* =========================
   SCAN SUCCESS (FIX)
========================= */
function onScanSuccess(decodedText) {
    if (scanLocked) return;
    scanLocked = true;

    stopScanner().then(() => {
        closeScanner();
        setTimeout(() => processBarcode(decodedText), 150);
    });
}
function processBarcode(barcode) {
    document.getElementById('productBarcode').value = barcode;

    const successMsg = document.getElementById('successMessage');
    successMsg.classList.add('show');
    setTimeout(() => successMsg.classList.remove('show'), 2500);

}
/* =========================
           STOP SCANNER
        ========================= */
function stopScanner() {
    if (!html5QrCode || !isScanning) return Promise.resolve();

    return html5QrCode.stop()
        .then(() => {
            html5QrCode.clear();
            isScanning = false;
        })
        .catch(() => { });
}

/* =========================
   CLOSE SCANNER
========================= */
function closeScanner() {
    document.getElementById('scannerOverlay').classList.remove('active');
}



// -------- Modal "Finaliser ma commande" --------
const orderModalEl = document.getElementById('orderViewModal');
const orderModal = new bootstrap.Modal(orderModalEl);
const ovmOrderNumber = document.getElementById('ovmOrderNumber');
const ovmHeader = document.getElementById('ovmHeader');
const ovmItems = document.getElementById('ovmItems');
const ovmHT = document.getElementById('ovmHT');
const ovmTVA = document.getElementById('ovmTVA');
const ovmRemise = document.getElementById('ovmRemise');
const ovmTotal = document.getElementById('ovmTotal');
const confirmBtn = document.getElementById('confirmOrderBtn');

let currentOrderId = null;

async function openOrderModal(orderId) {
    currentOrderId = orderId;
    ovmItems.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">Loading…</td></tr>`;
    ovmHeader.innerHTML = '';
    ovmOrderNumber.textContent = '';

    try {
        const res = await fetch(`/CRUD/GetOrderDetails?orderId=${encodeURIComponent(orderId)}`, { credentials: 'same-origin' });
        const json = await res.json();
        if (!json || !json.success) { return showInfo('❌', 'Commande introuvable.'); }

        const h = json.header;
        ovmOrderNumber.textContent = `(${h.orderNumber})`;

        ovmHeader.innerHTML = `
        <div class="row">
          <div class="col-md-6">
            <div><strong>Customer : </strong>${escapeHtml(h.clientName || '')}</div>
            <div><strong>Phone : </strong>${escapeHtml(h.phone || '')}</div>
            <div><strong>Address : </strong>${escapeHtml(h.address || '')}</div>
            <div><strong>Email : </strong>${escapeHtml(h.email || '')}</div>
          </div>
          <div class="col-md-6" style="text-align:right">
            <div><strong>Date : </strong>${escapeHtml(h.orderDate || '')}</div>
            <div><strong>Invoice No. : </strong>${escapeHtml(h.orderNumber || '')}</div>
          </div>
        </div>`;

        if (!Array.isArray(json.items) || json.items.length === 0) {
            ovmItems.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-3">No items.</td></tr>`;
        } else {
            ovmItems.innerHTML = json.items.map(it => `
          <tr>
            <td>${escapeHtml(it.reference || '')}</td>
            <td>${escapeHtml(it.name || '')}</td>
            <td class="text-end">${fmtCFA_noDev(it.unitPrice)}</td>
            <td class="text-end">${Number(it.quantity).toLocaleString('en-US')}</td>
            <td class="text-end fw-semibold">${fmtCFA_noDev(it.lineTotal)}</td>
          </tr>
        `).join('');
        }

        ovmHT.textContent = fmtCFA(h.ht);
        ovmTVA.textContent = fmtCFA(h.tva);
        ovmRemise.textContent = fmtCFA(h.remise);
        ovmTotal.textContent = fmtCFA(h.total);

        orderModal.show();
        $('#overlayCommade').show();

    } catch (e) {
        showInfo('❌', 'Erreur de chargement de la commande.');
    }
}
$(".fermerCommande").click(function () {
    $('#overlayCommade').hide();
})
// Confirmer la vente => statutCommande = 1
confirmBtn.addEventListener('click', async () => {
    if (!currentOrderId) return;
    try {
        // Confirmation côté serveur (statutCommande = 1)
        const url = new URL(window.location.href);
        const parts = url.pathname.split('/').filter(Boolean);
        const i = parts.findIndex(p => p.toLowerCase() === 'detailact');
        const id = (i >= 0 && parts[i + 1]) ? parts[i + 1] : null;

        // Query string: ?Act=31679 (gère Act/act)
        const act = url.searchParams.get('Act') || url.searchParams.get('act');

        if (!id || !act) {
            console.warn('Impossible de déterminer id ou Act depuis l’URL.');
        }
        const body = new URLSearchParams();
        body.append('orderId', String(currentOrderId));
        const res = await fetch('/CRUD/ConfirmOrder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            credentials: 'same-origin',
            body
        });
        const json = await res.json();
        if (json && json.success) {
            orderModal.hide();
            $('#overlayCommade').hide();
            loadPending();
            showInfo('✅', 'Vente confirmée avec succès.');
            sessionStorage.setItem('orderNumber', currentOrderId);
            setTimeout(function () { window.location.href = window.location.origin + '/Business/Sale'; }, 800);
        } else {
            showInfo('⚠️', json?.message || 'Impossible de confirmer la vente.');
        }
    } catch (e) {
        showInfo('❌', 'Erreur réseau.');
    }
});

// -------- Modal d'info/succès --------
const infoModal = new bootstrap.Modal(document.getElementById('infoModal'));
function showInfo(icon, text) {
    document.getElementById('infoModalIcon').textContent = icon || 'ℹ️';
    document.getElementById('infoModalText').textContent = text || '';
    infoModal.show();
}

// Charge initial
//loadPending();
function afficherModules(modules) {
    const container = $("#modulesContainer");
    container.empty(); // Vide les modules existants

    const idAct = getQueryParam("Act"); // utile pour construire les URLs dynamiques
    const idAUt = '@Session["idAUt"]';
    const random1 = '@ViewBag.random';
    const random2 = '@ViewBag.r';
    const urlBoutique = `/Home/Boutique/${idAct}`;
    var hidden = "";
    if (role == 2) { //Gerant
        hidden = 'hidden';
    }
    modules.forEach(module => {
        let html = "";

        if (module.IdModule == 1) {
            /*            html = `
                                    <div class="module-section">
                                        <div class="module-header">${module.NomModule}</div>
                                        <div class="module-grid">
                                            <button class="btn btn-marchandise module-button" onclick="location.href='/Home/Vente/${module.user}?Act=${idAct}'">                
                                                <span class="btn-text">Sale</span>
                                                <div class="video-icon" title='Démo' data-video="vente" onclick="openDemo(event)"></div>
                                            </button>
                                            <button class="btn btn-marchandise module-button" onclick="location.href='/Home/Achat/${module.user}?Act=${idAct}'">                
                                                <span class="btn-text">Purchase</span>
                                                <div class="video-icon" title='Démo' data-video="achat" onclick="openDemo(event)"></div>
                                            </button>
                                            <button class="btn btn-marchandise module-button" onclick="openConfirmModal('Inventaire')">                
                                                <span class="btn-text">Inventory</span>
                                                <div class="video-icon" title='Démo' data-video="Inventaire" onclick="openDemo(event)"></div>
                                            </button>
                                            <button class="btn btn-marchandise module-button" onclick="openConfirmModal('Caisse')">                
                                                <span class="btn-text">Cash register</span>
                                                <div class="video-icon" title='Démo' data-video="Caisse" onclick="openDemo(event)"></div>
                                            </button>
                                            <button class="btn btn-marchandise module-button" onclick="openConfirmModal('Depense')">                
                                                <span class="btn-text">Expenses</span>
                                                <div class="video-icon" title='Démo' data-video="depense" onclick="openDemo(event)"></div>
                                            </button>
                                            <button hidden class="module-button" onclick="location.href='/Home/user_all_activite/${module.user}?Act=${idAct}'">Employés(0)</button>
                                            <button class="btn btn-marchandise module-button" onclick="openConfirmModal('Client')">                
                                                <span class="btn-text">Customer</span>
                                                <div class="video-icon" title='Démo' data-video="Client" onclick="openDemo(event)"></div>
                                            </button>
                                            <button class="btn btn-marchandise module-button" onclick="openConfirmModal('fournisseur')">                
                                                <span class="btn-text">Supplier</span>
                                                <div class="video-icon" title='Démo' data-video="Fournisseur" onclick="openDemo(event)"></div>
                                            </button>
                                            <button class="btn btn-marchandise module-button" onclick="openConfirmModal('Marchandise')">
                                                <span class="btn-text">Merchandise</span>
                                                <div class="video-icon" title='Démo' data-video="Marchandise" onclick="openDemo(event)"></div>
                                            </button>
                                            <button class="btn btn-marchandise module-button" onclick="openConfirmModal('Commande')">
                                                <span class="btn-text">Orders received</span>
                                            </button>
                                            <button hidden class="module-button" onclick="location.href='/Home/Etat_ventes/${idAUt}?xαπ=${random1}${random1}${random1}&Act=${idAct}&απ=${random2}${random1}${random1}'">Etats</button>
                                        </div>
                                    </div>`;*/
            html = `

                    <div class="row">
                        <!-- Manage my Business -->
                        <div class="col-lg-4">
                            <div class="dashboard-card">
                                <div class="card-header-custom business-header">
                                    Manage my Business
                                </div>
                                <div class="row-buttons">
                                    <button class="btn-action btn-coral btn-grid" onclick="location.href='/Home/Vente/${module.user}?Act=${idAct}'">
                                        <span class="btn-text">Sale</span>
                                        <div class="video-icon" title='Démo' data-video="vente" onclick="openDemo(event)"></div>
                                    </button>
                                    <button class="btn-action btn-coral btn-grid"onclick="location.href='/Home/Achat/${module.user}?Act=${idAct}'">
                                        <span class="btn-text">Purchase</span>
                                        <div class="video-icon" title='Démo' data-video="achat" onclick="openDemo(event)"></div>
                                    </button>
                                    <button class="btn-action btn-coral btn-grid" onclick="openConfirmModal('Inventaire')">
                                        <span class="btn-text">Inventory</span>
                                        <div class="video-icon" title='Démo' data-video="Inventaire" onclick="openDemo(event)"></div>
                                    </button>
                                </div>
                                <div class="row-buttons">
                                    <button class="btn-action btn-coral btn-grid" onclick="openConfirmModal('Caisse')">
                                        <span class="btn-text">Cash register</span>
                                        <div class="video-icon" title='Démo' data-video="Caisse" onclick="openDemo(event)"></div>
                                    </button>
                                    <button class="btn-action btn-coral btn-grid" onclick="openConfirmModal('Depense')">
                                        <span class="btn-text">Expenses</span>
                                        <div class="video-icon" title='Démo' data-video="depense" onclick="openDemo(event)"></div>
                                    </button>
                                    <button class="btn-action btn-coral btn-grid" onclick="openConfirmModal('Client')">
                                        <span class="btn-text">Customer</span>
                                        <div class="video-icon" title='Démo' data-video="Client" onclick="openDemo(event)"></div>
                                    </button>
                                </div>
                                <div class="row-buttons">
                                    <button class="btn-action btn-coral btn-grid" onclick="openConfirmModal('fournisseur')">
                                        <span class="btn-text">Supplier</span>
                                        <div class="video-icon" title='Démo' data-video="Fournisseur" onclick="openDemo(event)"></div>
                                    </button>
                                    <button class="btn-action btn-coral btn-grid" onclick="openConfirmModal('Marchandise')">
                                        <span class="btn-text">Merchandise</span>
                                        <div class="video-icon" title='Démo' data-video="Marchandise" onclick="openDemo(event)"></div>
                                    </button>
                                </div>
                            </div>
                        </div>

                        <!-- Manage My E-commerce Shop -->
                        <div class="col-lg-4">
                            <div class="dashboard-card">
                                <div class="card-header-custom ecommerce-header">
                                    Manage My E-commerce Shop
                                </div>
                                <button class="btn-action btn-orange" onclick="window.open('${urlBoutique}', '_blank')">View my E-shop and share</button>
                                <button class="btn-action btn-orange" onclick="openConfirmModal('Marchandise')">
                                    <span class="btn-text">Add or delete Product in my E-shop (images and videso)</span>
                                </button>
                                <button class="btn-action btn-orange" onclick="openConfirmModal('Commande')">
                                    <span class="btn-text">Manage Purchases Orders received in my E-Shop</span>
                                </button>

                            </div>
                        </div>

                        <!-- Manage My Social Media -->
                        <div class="col-lg-4">
                            <div class="dashboard-card">
                                <div class="card-header-custom social-header">
                                    Manage My Social Media
                                </div>
                                <button class="btn-action btn-orange">Connect my Social Media</button>
                                <button class="btn-action btn-orange">Publish posts to my Social Media</button>
                                <button class="btn-action btn-orange">Delete posts to my Social Media</button>
                                <button class="btn-action btn-orange">Track likes, Views, etc</button>
                            </div>
                        </div>
                    </div>`;
        }
        else if (module.IdModule == 3) {
            html = `
                        <div class="module-section" style="max-width: 550px;" ${hidden}>
                            <div class="module-header">${module.NomModule}</div>
                            <div class="module-grid">
                                <button class="module-button" onclick="location.href='/Paie/param_Paie/${module.user}?libelle=${idAct}'">Paramétrer la société</button>
                                <button class="module-button" onclick="location.href='/Paie/Add_employe/${module.user}?libelle=${idAct}'">Enregistrer un employé</button>
                                <button class="module-button" onclick="location.href='/Paie/param_consult/${module.user}?libelle=${idAct}'">Visualiser / Imprimer Bulletin de Paie</button>
                                <button class="module-button" onclick="location.href='/Paie/Employe/${module.user}?libelle=${idAct}'">Liste des employés</button>
                            </div>
                        </div>`;
        }

        container.append(html);
    });
}


function afficherDetails(activites) {
    const detail = activites[0];
    if (!detail) return;

    const idAUt = detail.idAUt;
    const idAct = detail.idAct;
    role = detail.role;

    const editUrl = `/Home/Detail_Activite/${idAUt}?Act=${idAct}`;
    const dashboardUrl = `/Home/Dashboard/${idAUt}`;
    const urlBoutique = `/Home/Boutique/${idAct}`;
    let expirationHtml = "";
    if (detail.date_fin_act) {
        var dateFin = new Date(detail.date_fin_act);
        var joursDiff = Math.floor((new Date() - dateFin) / (1000 * 60 * 60 * 24));
        if (joursDiff > 0) {
            expirationHtml = `<span style="font-size:18px;">Expiré il y a &nbsp;</span><strong style="color:red;font-size:20px;">${joursDiff} jour(s)</strong>`;
            window.addEventListener("load", function () {
                const overlay = document.getElementById("maintenanceOverlay");
                const iframe = document.getElementById("maintenanceFrame");

                setTimeout(() => {
                    overlay.style.display = "flex";
                    $("#statutBoutik").html('🚧 ' + expirationHtml);
                }, 50); // délai en millisecondes
            });
        }
    }
    var hidden = "";
    if (role == 2) { //Gerant
        hidden = 'hidden';
    }

    const html = `
    <div class="row" style="border: 2px solid; border-radius: 50px; margin-top: -20px; background: linear-gradient(90deg, rgba(87,75,144,1) 0%, rgba(103,119,239,1) 100%); color: #fff; margin-top: -47px;">
        <div class="col-md-12">
            <div class="float-left">
                <h6 style="margin-bottom: -60px;">
                    <a ${hidden} href="${dashboardUrl}" style="color: #fff;"><i class="fa fa-home"></i> Home</a>
                    <span ${hidden}>/</span>
                    <strong style="font-weight: bold;"><i class="fa fa-university"></i> ${detail.Denomination}</strong>
                </h6>
            </div>
            <div class="float-right">
                <a ${hidden} href="${editUrl}" class="btn btn-sm btn-warning" id="edit_act">Edit ${detail.Denomination}</a><br />
            </div>
        </div>
    </div>
    <div class="row justify-content-center" style="text-align:center" hidden>
        <div class="col-md-12">
            <a href="${urlBoutique}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-success">View my store</a>
        </div>
    </div>
    <br />
    <div class="row">
        <div class="col-md-12">
            <div class="row" ${hidden}>
                <div class="col-md-3">
                    <div class="row">
                        <div class="col-md-12">
                            <div class="float-left">
                                <a class="btn btn-sm btn-success" href="${dashboardUrl}" id="btn_retour"><i class="fa fa-reply"></i> Back</a>
                            </div>
                            <div class="float-right">
                            </div>
                        </div>
                    </div>
                </div>
                <div class="col-md-6 text-center">
                    ${expirationHtml}
                </div>
                <div class="col-md-3"></div>
            </div>
        </div>
    </div>`;

    $("#All_Activities").html(html);
}


function formatDate(dateStr) {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return d.toLocaleDateString("fr-FR");
}

function openConfirmModal(type) {
    switch (type) {
        case 'Marchandise':
            openModal('marchandiseModal');
            GetCategorieProduit();
            chargerClassement();
            if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
                var bar1 = document.getElementById('marchandiseListReportActionBar');
                var bar2 = document.getElementById('meilleursVendeursReportActionBar');
                if (bar1) { bar1.innerHTML = window.ReportUtils.createReportActionBar('marchandiseListReportPrintArea', 'Liste des marchandises', 'liste_marchandises', { categorieElId: 'categorieChoix' }); bar1.style.display = 'block'; }
                if (bar2) { bar2.innerHTML = window.ReportUtils.createReportActionBar('meilleursVendeursReportPrintArea', 'Meilleurs vendeurs', 'meilleurs_vendeurs', { dateDebutElId: 'dateDebutP', dateFinElId: 'dateFinP' }); bar2.style.display = 'block'; }
            }
            break;
        case 'Client':
            openModal('clientModal');
            GetClient();
            if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
                var bar1 = document.getElementById('clientsListReportActionBar');
                var bar2 = document.getElementById('rapportClientReportActionBar');
                if (bar1) { bar1.innerHTML = window.ReportUtils.createReportActionBar('clientsListReportPrintArea', 'Liste des clients', 'liste_clients'); bar1.style.display = 'block'; }
                if (bar2) { bar2.innerHTML = window.ReportUtils.createReportActionBar('rapportClientReportPrintArea', 'État des clients', 'etat_clients'); bar2.style.display = 'block'; }
            }
            break;
        case 'fournisseur':
            openModal('FournisseurModal');
            GetFournisseur();
            if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
                var bar1 = document.getElementById('fournisseursListReportActionBar');
                var bar2 = document.getElementById('rapportFournisseurReportActionBar');
                if (bar1) { bar1.innerHTML = window.ReportUtils.createReportActionBar('fournisseursListReportPrintArea', 'Liste des fournisseurs', 'liste_fournisseurs'); bar1.style.display = 'block'; }
                if (bar2) { bar2.innerHTML = window.ReportUtils.createReportActionBar('rapportFournisseurReportPrintArea', 'Rapport des fournisseurs', 'rapport_fournisseurs'); bar2.style.display = 'block'; }
            }
            break;
        case 'Depense':
            openModal('DepenseModal');
            GetCategorie();
            GetDepense();
            if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
                var bar = document.getElementById('depenseReportActionBar');
                if (bar) { bar.innerHTML = window.ReportUtils.createReportActionBar('depenseReportPrintArea', 'Rapport des dépenses', 'depenses', { dateDebutElId: 'Datedebut', dateFinElId: 'DateFin', categorieElId: 'categorie' }); bar.style.display = 'block'; }
            }
            break;
        case 'Caisse':
            openModal('CaisseModal');
            navigateTo('VenteReel');

            $('#debutVenteReel').val(defaultDateTime);
            $('#findVenteReel').val(defaultDateTime);
            filterVenteReel();
            if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
                var bar = document.getElementById('venteReelReportActionBar');
                if (bar) { bar.innerHTML = window.ReportUtils.createReportActionBar('venteReelReportPrintArea', 'Ventes réelles (Caisse)', 'ventes_reelles', { dateDebutElId: 'debutVenteReel', dateFinElId: 'findVenteReel' }); bar.style.display = 'block'; }
            }
            break;
        case 'Inventaire':
            openModal('InventaireModal');
            chargerInventaire();
            if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
                var bar = document.getElementById('inventaireReportActionBar');
                if (bar) { bar.innerHTML = window.ReportUtils.createReportActionBar('inventaireReportPrintArea', 'Gestion des inventaires', 'inventaire'); bar.style.display = 'block'; }
            }
            break;
        case "Commande":
            openModal('CommandeModal'); // loadPending appelé dans openModal
            break;
        default:
            console.log('Type non reconnu:', type);
    }
}
function navigateTo(module) {
    console.log(`Navigation vers le module: ${module}`);
    switch (module) {
        case "VenteReel":
            toggleForms("partieStructureVentesReel");
            break;
        case "DetailVenteReel":
            toggleForms("partieStructureDetailVentesReel");

            $('#debutDetailVenteReel').val(defaultDateTime);
            $('#findDetailVenteReel').val(defaultDateTime);
            filterVenteReelDetail();
            if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
                var bar = document.getElementById('detailVenteReelReportActionBar');
                if (bar) { bar.innerHTML = window.ReportUtils.createReportActionBar('detailVenteReelReportPrintArea', 'Détails ventes réelles (Caisse)', 'details_ventes_reelles', { dateDebutElId: 'debutDetailVenteReel', dateFinElId: 'findDetailVenteReel' }); bar.style.display = 'block'; }
            }
            break;
        case "CaisseNet":
            toggleForms("partieStructureCaisseNette");

            $('#debutCaisseNet').val(defaultDateTime);
            $('#finCaisseNet').val(defaultDateTime);
            filterCaisseNet();
            if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
                var bar = document.getElementById('caisseNetteReportActionBar');
                if (bar) { bar.innerHTML = window.ReportUtils.createReportActionBar('caisseNetteReportPrintArea', 'Caisse nette (Caisse)', 'caisse_nette', { dateDebutElId: 'debutCaisseNet', dateFinElId: 'finCaisseNet' }); bar.style.display = 'block'; }
            }
            break;
        case "MargeBrute":
            toggleForms("partieStructureMargeBrute");

            $('#debutMarge').val(defaultDateTime);
            $('#finMarge').val(defaultDateTime);
            filterMarge();
            if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
                var bar = document.getElementById('margeBruteReportActionBar');
                if (bar) { bar.innerHTML = window.ReportUtils.createReportActionBar('margeBruteReportPrintArea', 'Marge Brute (Caisse)', 'marge_brute', { dateDebutElId: 'debutMarge', dateFinElId: 'finMarge' }); bar.style.display = 'block'; }
            }
            break;
    }
    // Effet visuel simple sur le clic
    //event.target.style.transform = 'scale(0.95)';
    //setTimeout(() => {
    //    event.target.style.transform = '';
    //}, 100);

    //// Simuler la navigation
    //setTimeout(() => {
    //    alert(`Redirection vers le module: ${module.charAt(0).toUpperCase() + module.slice(1)}`);
    //    // Ici vous pouvez remplacer par votre logique de navigation
    //    // window.location.href = `/modules/${module}`;
    //}, 150);

}
function toggleForms(showId) {
    // Liste des IDs des formulaires
    let forms = ["partieStructureVentesReel", "partieStructureDetailVentesReel", "partieStructureCaisseNette", "partieStructureMargeBrute"];
    forms.forEach(id => {
        let elem = document.getElementById(id);
        if (elem) {
            if (id === showId) {
                elem.classList.add("active");
                elem.classList.remove("hidden");
            } else {
                elem.classList.remove("active");
                elem.classList.add("hidden");
            }
        }
    });
}
function forceCleanupOverlays() {
    try {
        document.body.style.overflow = 'auto';
        $('#overlay, #overlayCat, #overlayCommade').hide();
        var loadingOv = document.getElementById('reportLoadingOverlay');
        if (loadingOv) loadingOv.style.display = 'none';
        if (typeof window.ReportUtils !== 'undefined') {
            if (window.ReportUtils.closeReportWhatsAppModal) window.ReportUtils.closeReportWhatsAppModal();
            if (window.ReportUtils.closeReportEmailModal) window.ReportUtils.closeReportEmailModal();
        }
        document.querySelectorAll('.modal-backdrop').forEach(function (el) { el.remove(); });
        document.querySelectorAll('.fullscreen-modal').forEach(function (el) { el.style.display = 'none'; });
        document.querySelectorAll('.report-email-modal').forEach(function (el) { el.style.display = 'none'; });
    } catch (e) { if (typeof console !== 'undefined') console.warn('forceCleanupOverlays:', e); }
}
window.forceCleanupOverlays = forceCleanupOverlays;
function openModal(modalId) {
    forceCleanupOverlays();
    var el = document.getElementById(modalId);
    if (el) el.style.display = 'block';
    document.body.style.overflow = 'hidden';
    if (modalId === 'CommandeModal' && typeof loadPending === 'function') loadPending();
}
function closeModal(modalId) {
    var el = document.getElementById(modalId);
    if (el) el.style.display = 'none';
    forceCleanupOverlays();
}
function AjourProduit() {
    resetProduit();
    document.getElementById('titleProd').textContent = "Add Product";
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframe').addClass('show');
    for (var i = 1; i <= 4; i++) {
        resetImage(i);
    }
    $("#audioClear").click();
    $("#videoClear").click();
}
function AjourDepense() {
    resetDepense();
    document.getElementById('titleDepense').textContent = "Add Expense";
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeDepense').addClass('show');
}
function AjourClient() {
    resetClient();
    document.getElementById('titleCl').textContent = "Add a Customer";
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeClient').addClass('show');
}
function AjourFournisseur() {
    resetFournisseur();
    document.getElementById('titleFourn').textContent = "Add a Supplier";
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeFournisseur').addClass('show');
}
function AjoutCateogie() {
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeCategorie').addClass('show');
}
function openHistorieIframeClient(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    $("#HistorieID").val(cells.eq(0).text())
    document.getElementById('nameClient').textContent = cells.eq(1).text();
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#HistorieClientModal').addClass('show');
    GetDataVente();
    if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
        var bar1 = document.getElementById('histoClientRestantesActionBar');
        var bar2 = document.getElementById('histoClientPayeesActionBar');
        if (bar1) { bar1.innerHTML = window.ReportUtils.createReportActionBar('histoClientRestantesPrintArea', 'Historique client - Factures Restantes', 'histo_client_restantes', { dateDebutElId: 'DatedebutH', dateFinElId: 'DateFinH', clientNameElId: 'nameClient' }); bar1.style.display = 'block'; }
        if (bar2) { bar2.innerHTML = window.ReportUtils.createReportActionBar('histoClientPayeesPrintArea', 'Historique client - Factures Payées', 'histo_client_payees', { dateDebutElId: 'DatedebutH', dateFinElId: 'DateFinH', clientNameElId: 'nameClient' }); bar2.style.display = 'block'; }
    }
}
function FermerHistDep() {
    $('.erreur').text('');
    $('#overlay').hide();             // afficher l’overlay
    $('#HistorieClientModal').removeClass('show');
}
function FermerCategorie() {
    $('.erreur').text('');
    $('#overlay').hide();             // afficher l’overlay
    $('#editIframeCategorie').removeClass('show');
}
function resetDepense() {
    $("#editIdDep").val("");
    $("#categorieAdd").val("0").trigger('change');
    $("#nature").val('');
    $("#montant").val('');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('dateDep').value = today;

    $('.input_focus').siblings('span.erreur').hide();
}
function resetClient() {
    $("#editIdCl").val("");
    $("#nomComplet").val("");
    $("#adresse").val("");
    $("#phone").val("");
    $("#observation").val("");
    $("#email").val("");
    if (typeof buildPhoneCountrySelect === 'function') buildPhoneCountrySelect('phoneCountryCode', '+221');
    $('.input_focus').siblings('span.erreur').hide();
}
function resetFournisseur() {
    $("#editIdFourn").val("");
    $("#nomCompletF").val("");
    $("#adresseF").val("");
    $("#phoneF").val("");
    if (typeof buildPhoneCountrySelect === 'function') buildPhoneCountrySelect('phoneFCountryCode', '+221');
    $('.input_focus').siblings('span.erreur').hide();
}
function resetProduit() {
    $('#editId').val("");
    $('#productName').val("");
    $('#productPrice').val("");
    $('#productWeight').val("");
    $('#productBarcode').val("");
    $('#condition').val("");
    const condEditor = document.getElementById('conditionEditor');
    if (condEditor) condEditor.innerHTML = '';
    $('#reference').val("");
    $('#categorieChoix_next').val(0).trigger('change');
    $('.input_focus').siblings('span.erreur').hide();
    for (var i = 1; i <= 4; i++) {
        resetImage(i);
    }
}
// ==============================
// CONFIG
// ==============================
const DEFAULT_IMG = "../../images/logo_defaut.png";
//const MAX_IMG_BYTES = 100 * 1024; // 100 Ko
const PICKERS = [1, 2, 3, 4];     // 4 emplacements visibles en même temps (une page)

// Optional: tes images existantes (URLs) — côté serveur, alimente ce tableau.
let productImages = []; // ex: [".../p1.jpg", ".../p2.jpg", ...]

// Pagination: une “page” = 4 images (un slot par picker)
let galleryPage = 1;
const PAGE_SIZE = PICKERS.length;

// ==============================
// HELPERS GENERIQUES (compression/chargement)
// ==============================
function canvasToBlob(canvas, type, quality) {
    return new Promise(resolve => canvas.toBlob(b => resolve(b), type, quality));
}
function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = e => { URL.revokeObjectURL(url); reject(e); };
        img.src = url;
    });
}
function renameToJpeg(fileName) {
    const base = fileName.replace(/\.[^.]+$/, '');
    return base + '.jpg';
}
const MAX_IMG_BYTES = 100 * 1024; // 100 Ko
//const DEFAULT_IMG = 'data:image/svg+xml;base64,...'; // votre image par défaut
let currentCameraImageIndex = null;
let cameraStream = null;
let cropper = null;
let capturedImageBlob = null;
async function compressImageToMaxBytes(file, maxBytes, maxW = 1600, maxH = 1600) {
    const img = await loadImageFromFile(file);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    // 1) redimensionnement dans un cadre max
    let w = img.width, h = img.height;
    const ratio = Math.min(1, maxW / w, maxH / h);
    w = Math.max(1, Math.round(w * ratio));
    h = Math.max(1, Math.round(h * ratio));

    canvas.width = w; canvas.height = h;
    ctx.drawImage(img, 0, 0, w, h);

    let quality = 0.9;
    let blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    let steps = 0;

    // 2) baisse progressive qualité, puis downscale si besoin
    while (blob && blob.size > maxBytes && steps < 12) {
        if (quality > 0.55) {
            quality -= 0.1;
        } else {
            w = Math.max(1, Math.round(w * 0.85));
            h = Math.max(1, Math.round(h * 0.85));
            canvas.width = w; canvas.height = h;
            ctx.drawImage(img, 0, 0, w, h);
            quality = 0.7;
        }
        blob = await canvasToBlob(canvas, 'image/jpeg', quality);
        steps++;
    }

    if (!blob) return null;
    if (blob.size <= maxBytes) {
        return new File([blob], renameToJpeg(file.name), { type: 'image/jpeg', lastModified: Date.now() });
    }
    return null;
}

// ==============================
// MAPPING D’ELEMENTS PAR INDEX
// ==============================
/*function els(i) {
    return {
        file: document.getElementById(`productImage${i}`),
        trig: document.getElementById(`imgTrigger${i}`),
        prev: document.getElementById(`imgPreview${i}`),
        err: document.getElementById(`imgError${i}`),
        info: document.getElementById(`imgInfo${i}`),
        reset: document.getElementById(`imgReset${i}`),
        hid: document.getElementById(`imgRemoved${i}`) // "1"=absente, "0"=présente
    };
}*/

function els(i) {
    return {
        file: document.getElementById(`productImage${i}`),
        trig: document.getElementById(`imgTrigger${i}`),
        prev: document.getElementById(`imgPreview${i}`),
        err: document.getElementById(`imgError${i}`),
        info: document.getElementById(`imgInfo${i}`),
        reset: document.getElementById(`imgReset${i}`),
        hid: document.getElementById(`imgRemoved${i}`),
        gallery: document.getElementById(`imgGallery${i}`),
        camera: document.getElementById(`imgCamera${i}`)
    };
}
async function processImageFile(file, i) {
    const { err, prev, trig, info, reset, hid } = els(i);

    if (err) err.textContent = '';

    if (!file) {
        resetImage(i);
        return;
    }

    if (!file.type.startsWith('image/')) {
        err && (err.textContent = "Veuillez choisir un fichier image.");
        return false;
    }

    // Compression
    const compressed = await compressImageToMaxBytes(file, MAX_IMG_BYTES).catch(() => null);
    if (!compressed) {
        err && (err.textContent = "Impossible de compresser sous 100 Ko.");
        return false;
    }

    // Remplace le File dans l'input
    const dt = new DataTransfer();
    dt.items.add(compressed);
    els(i).file.files = dt.files;

    // Preview
    const reader = new FileReader();
    reader.onload = e => {
        if (prev) { prev.src = e.target.result; prev.hidden = false; }
        if (trig) trig.classList.add('has-image');
        if (reset) reset.hidden = false;
        if (info) info.textContent = `${compressed.name} (${Math.round(compressed.size / 1024)} Ko)`;
        if (hid) hid.value = '0';
    };
    reader.readAsDataURL(compressed);

    return true;
}
// ==============================
// UI HELPERS PAR PICKER
// ==============================
function resetImage(i) {
    const { file, prev, trig, info, reset, hid } = els(i);
    if (file) file.value = '';
    if (prev) { prev.src = DEFAULT_IMG; prev.hidden = true; }
    if (trig) trig.classList.remove('has-image');
    if (info) info.textContent = '';
    if (reset) reset.hidden = true;
    if (hid) hid.value = '1';
}

function setPreviewFromSrc(i, src) {
    const { prev, trig, info, reset, hid, err } = els(i); // els(i) doit exister
    if (!prev || !trig || !info || !reset) return;

    if (err) err.textContent = "";

    // Pas de source réelle -> placeholder et "removed=1"
    if (!src) {
        prev.src = DEFAULT_IMG;
        prev.hidden = false;
        trig.classList.add('has-image');
        info.textContent = "Aucune image (placeholder)";
        reset.hidden = false;
        if (hid) hid.value = '1';   // <-- important: pas d'image réelle
        return;
    }

    // Source réelle -> preview et "removed=0"
    prev.onerror = () => { prev.src = DEFAULT_IMG; };
    prev.src = src;
    prev.hidden = false;
    trig.classList.add('has-image');
    info.textContent = "Image existante (cliquez pour changer)";
    reset.hidden = false;
    if (hid) hid.value = '0';
}


// Récupère une URL éventuelle depuis une ligne (au cas où tu remplis depuis un tableau)
// Récupère une URL éventuelle à l'index de colonne donné
function getCellImageSrcAt($row, colIndex) {
    // a) <td> avec <img>
    const img = $row.find(`td:eq(${colIndex}) img`)[0];
    if (img && img.getAttribute('src')) return img.getAttribute('src').trim();

    // b) data-img sur le td ou un enfant
    const $carrier = $row.find(`td:eq(${colIndex}), td:eq(${colIndex}) [data-img]`).first();
    const dataAttr = $carrier.data && $carrier.data('img');
    if (dataAttr) return String(dataAttr).trim();

    // c) texte brut
    const txt = $row.find(`td:eq(${colIndex})`).text().trim();
    if (txt) return txt;

    return "";
}



/////////////////////////////////////SON & VIDEO/////////////////////////////////
const mediaModalEl = document.getElementById('mediaModal');
let bsMediaModal = null;
if (window.bootstrap && window.bootstrap.Modal) {
    bsMediaModal = new bootstrap.Modal(mediaModalEl);
    document.getElementById('openMediaModal').addEventListener('click', () => bsMediaModal.show());
} else {
    // Fallback minimal si Bootstrap non chargé
    document.getElementById('openMediaModal').addEventListener('click', () => {
        mediaModalEl.style.display = 'block';
        mediaModalEl.classList.add('show');
    });
    mediaModalEl.querySelector('.btn-close').addEventListener('click', () => {
        mediaModalEl.style.display = 'none';
        mediaModalEl.classList.remove('show');
    });
    document.getElementById('mediaApply').addEventListener('click', () => {
        mediaModalEl.style.display = 'none';
        mediaModalEl.classList.remove('show');
    });
}

// Elements
const audioInput = document.getElementById('audioInput');
const audioInfo = document.getElementById('audioInfo');
const audioPrevW = document.getElementById('audioPreviewWrap');
const audioPrev = document.getElementById('audioPreview');
const audioClear = document.getElementById('audioClear');

const videoInput = document.getElementById('videoInput');
const videoInfo = document.getElementById('videoInfo');
const videoPrevW = document.getElementById('videoPreviewWrap');
const videoPrev = document.getElementById('videoPreview');
const videoPreviewPlaceholder = document.getElementById('videoPreviewPlaceholder');
const videoClear = document.getElementById('videoClear');

function updateVideoPreviewDisplay(hasVideo) {
    if (videoPreviewPlaceholder) videoPreviewPlaceholder.style.display = hasVideo ? 'none' : 'flex';
    if (videoPrev) {
        videoPrev.style.display = hasVideo ? 'block' : 'none';
        if (hasVideo && videoPrev.src) { try { videoPrev.load(); } catch (e) {} }
    }
    if (videoClear) videoClear.hidden = !hasVideo;
    if (videoPrevW && !videoPreviewPlaceholder) videoPrevW.style.display = hasVideo ? 'block' : 'none';
}

let videoURL = null;
let audioURL = null;

function revoke(url) { try { url && URL.revokeObjectURL(url); } catch (e) { } }

// Audio change
let processedAudioBlob = null;

audioInput.addEventListener('change', async () => {
    const f = audioInput.files?.[0] || null;
    const audioProcess = document.getElementById('audioProcess');
    const audioProgressBar = document.getElementById('audioProgressBar');
    const audioProgress = document.getElementById('audioProgress');

    audioInfo.textContent = '';
    audioProcess.style.display = 'none';

    if (audioURL) URL.revokeObjectURL(audioURL);
    if (processedAudioBlob) processedAudioBlob = null;

    if (f) {
        audioURL = URL.createObjectURL(f);
        const tempAudio = document.createElement('audio');
        tempAudio.src = audioURL;

        tempAudio.addEventListener('loadedmetadata', async function () {
            const duration = tempAudio.duration;

            if (duration > 30) {
                // Afficher la barre de progression
                audioProcess.style.display = 'block';
                audioProgressBar.style.width = '0%';
                audioProgress.textContent = '0';
                audioInfo.textContent = `${f.name} - Découpage à 30s...`;

                try {
                    // Découper l'audio à 30 secondes avec callback de progression
                    processedAudioBlob = await trimAudio(f, 30, (percent) => {
                        audioProgressBar.style.width = percent + '%';
                        audioProgress.textContent = Math.round(percent);
                    });

                    // Créer une nouvelle URL pour l'audio découpé
                    if (audioURL) URL.revokeObjectURL(audioURL);
                    audioURL = URL.createObjectURL(processedAudioBlob);
                    audioPrev.src = audioURL;
                    audioPrevW.style.display = 'block';

                    audioInfo.textContent = `${f.name} - Limité à 30s (${Math.round(processedAudioBlob.size / 1024)} Ko)`;
                    audioProcess.style.display = 'none';
                } catch (error) {
                    console.error('Erreur lors du découpage:', error);
                    audioInfo.textContent = 'Erreur lors du traitement de l\'audio';
                    audioProcess.style.display = 'none';
                }
            } else {
                // Audio déjà <= 30s
                processedAudioBlob = f;
                audioPrev.src = audioURL;
                audioPrevW.style.display = 'block';
                audioInfo.textContent = `${f.name} (${Math.round(f.size / 1024)} Ko)`;
            }
        });
    } else {
        audioPrev.pause?.();
        audioPrev.removeAttribute('src');
        audioPrevW.style.display = 'none';
    }

    if (document.getElementById('audioRemoved')) $('#audioRemoved').val('0');
});

// Fonction pour découper l'audio avec callback de progression
async function trimAudio(file, maxDuration, onProgress) {
    return new Promise((resolve, reject) => {
        const audio = document.createElement('audio');
        audio.src = URL.createObjectURL(file);

        audio.addEventListener('loadedmetadata', async () => {
            const duration = Math.min(audio.duration, maxDuration);

            try {
                const audioContext = new AudioContext();
                const source = audioContext.createMediaElementSource(audio);
                const dest = audioContext.createMediaStreamDestination();
                source.connect(dest);

                const recorder = new MediaRecorder(dest.stream, {
                    mimeType: 'audio/webm;codecs=opus',
                    audioBitsPerSecond: 128000
                });

                const chunks = [];
                recorder.ondataavailable = (e) => chunks.push(e.data);
                recorder.onstop = () => {
                    const blob = new Blob(chunks, { type: 'audio/webm' });
                    URL.revokeObjectURL(audio.src);
                    audioContext.close();
                    onProgress(100);
                    resolve(blob);
                };

                // Démarrer l'enregistrement
                audio.play();
                recorder.start();

                // Mettre à jour la progression
                const progressInterval = setInterval(() => {
                    if (audio.currentTime < duration && !audio.paused) {
                        const progress = (audio.currentTime / duration) * 100;
                        onProgress(Math.min(progress, 99));
                    } else {
                        clearInterval(progressInterval);
                    }
                }, 100);

                // Arrêter après 30 secondes
                setTimeout(() => {
                    clearInterval(progressInterval);
                    audio.pause();
                    recorder.stop();
                }, duration * 1000 + 100);

            } catch (error) {
                reject(error);
            }
        });

        audio.addEventListener('error', reject);
    });
}

// Gestionnaire pour le bouton de suppression
audioClear?.addEventListener('click', () => {
    audioInput.value = '';
    audioPrev.pause();
    audioPrev.removeAttribute('src');
    audioPrevW.style.display = 'none';
    if (audioURL) URL.revokeObjectURL(audioURL);
    audioURL = null;
    processedAudioBlob = null;
    audioInfo.textContent = '';
    document.getElementById('audioProcess').style.display = 'none';
    if (document.getElementById('audioRemoved')) $('#audioRemoved').val('1');
});

// Video change
let processedVideoBlob = null;

if (videoInput) videoInput.addEventListener('change', async () => {
    const f = videoInput.files?.[0] || null;
    const videoProcess = document.getElementById('videoProcess');
    const videoProgressBar = document.getElementById('videoProgressBar');
    const videoProgress = document.getElementById('videoProgress');

    videoInfo.textContent = '';
    videoProcess.style.display = 'none';

    if (videoURL) URL.revokeObjectURL(videoURL);
    if (processedVideoBlob) processedVideoBlob = null;

    if (f) {
        videoURL = URL.createObjectURL(f);
        const tempVideo = document.createElement('video');
        tempVideo.src = videoURL;

        tempVideo.addEventListener('loadedmetadata', async function () {
            const duration = tempVideo.duration;
            const maxDuration = 30;
            const maxSizeKo = 100;

            const needsCompress = duration > maxDuration || f.size > maxSizeKo * 1024;

            if (needsCompress) {
                videoProcess.style.display = 'block';
                videoProgressBar.style.width = '0%';
                videoProgress.textContent = '0';
                videoInfo.textContent = duration > maxDuration
                    ? `${f.name} - Découpage à 30s...`
                    : `${f.name} - Compression...`;

                try {
                    processedVideoBlob = await trimVideo(f, Math.min(duration, maxDuration), (percent) => {
                        videoProgressBar.style.width = percent + '%';
                        videoProgress.textContent = Math.round(percent);
                    });

                    // Compression jusqu'à < 800 Ko (éviter erreur 413)
                    const MAX_VIDEO_KO = 800;
                    if (processedVideoBlob.size > MAX_VIDEO_KO * 1024) {
                        videoInfo.textContent = `${f.name} - Compression vers < 800 Ko...`;
                        processedVideoBlob = await compressVideoUntilUnderMaxKo(processedVideoBlob, MAX_VIDEO_KO, (p) => {
                            videoProgressBar.style.width = p + '%';
                            videoProgress.textContent = Math.round(p);
                        });
                    }

                    if (videoURL) URL.revokeObjectURL(videoURL);
                    videoURL = URL.createObjectURL(processedVideoBlob);
                    videoPrev.src = videoURL;
                    updateVideoPreviewDisplay(true);

                    const label = duration > maxDuration
                        ? `Limité à 30s (${Math.round(processedVideoBlob.size / 1024)} Ko)`
                        : `Compressé (${Math.round(processedVideoBlob.size / 1024)} Ko)`;
                    videoInfo.textContent = `${f.name} - ${label}`;
                    videoProcess.style.display = 'none';
                } catch (error) {
                    console.error('Erreur lors du traitement:', error);
                    videoInfo.textContent = 'Erreur lors du traitement de la vidéo';
                    videoProcess.style.display = 'none';
                }
            } else {
                processedVideoBlob = f;
                videoPrev.src = videoURL;
                updateVideoPreviewDisplay(true);
                videoInfo.textContent = `${f.name} (${Math.round(f.size / 1024)} Ko)`;
            }
        });
    } else {
        videoPrev.pause?.();
        videoPrev.removeAttribute('src');
        updateVideoPreviewDisplay(false);
    }

    if (document.getElementById('videoRemoved')) $('#videoRemoved').val('0');
});

// Fonction pour découper la vidéo avec callback de progression
// targetBitrate: débit cible en bps (défaut 50000 = 50 kbps pour ~190 Ko pour 30s)
async function trimVideo(file, maxDuration, onProgress, targetBitrate) {
    const bitrate = targetBitrate || 50000; // 50 kbps pour rester sous 200 Ko
    return new Promise((resolve, reject) => {
        const video = document.createElement('video');
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');

        video.src = URL.createObjectURL(file);
        video.muted = true;

        video.addEventListener('loadedmetadata', async () => {
            const duration = Math.min(video.duration, maxDuration);
            const maxW = 320; // Résolution réduite pour taille fichier < 800 Ko
            const w = video.videoWidth, h = video.videoHeight;
            canvas.width = w > maxW ? maxW : w;
            canvas.height = w > maxW ? Math.round(h * (maxW / w)) : h;

            const stream = canvas.captureStream(12); // 12 fps au lieu de 24

            // Ajouter l'audio si disponible
            try {
                const audioContext = new AudioContext();
                const source = audioContext.createMediaElementSource(video);
                const dest = audioContext.createMediaStreamDestination();
                source.connect(dest);
                source.connect(audioContext.destination);

                if (dest.stream.getAudioTracks().length > 0) {
                    stream.addTrack(dest.stream.getAudioTracks()[0]);
                }
            } catch (e) {
                console.warn('Audio non disponible:', e);
            }

            const mimeOpts = [
                { mime: 'video/webm;codecs=vp9', bits: bitrate },
                { mime: 'video/webm;codecs=vp8', bits: bitrate },
                { mime: 'video/webm', bits: bitrate }
            ];
            let recorder;
            const opts = { videoBitsPerSecond: bitrate, audioBitsPerSecond: 32000 };
            for (const opt of mimeOpts) {
                if (MediaRecorder.isTypeSupported(opt.mime)) {
                    recorder = new MediaRecorder(stream, { mimeType: opt.mime, ...opts, videoBitsPerSecond: opt.bits });
                    break;
                }
            }
            recorder = recorder || new MediaRecorder(stream, opts);

            const chunks = [];
            recorder.ondataavailable = (e) => chunks.push(e.data);
            recorder.onstop = () => {
                const blob = new Blob(chunks, { type: 'video/webm' });
                URL.revokeObjectURL(video.src);
                onProgress(100); // Progression finale
                resolve(blob);
            };

            // Enregistrer la vidéo frame par frame (timeslice 500ms pour meilleur respect du bitrate)
            video.play();
            recorder.start(500);

            const renderFrame = () => {
                if (video.currentTime < duration && !video.paused) {
                    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

                    // Mettre à jour la progression
                    const progress = (video.currentTime / duration) * 100;
                    onProgress(Math.min(progress, 99)); // Max 99% pendant le traitement

                    requestAnimationFrame(renderFrame);
                } else {
                    video.pause();
                    recorder.stop();
                }
            };

            renderFrame();

            // Arrêter après 30 secondes
            setTimeout(() => {
                video.pause();
                recorder.stop();
            }, duration * 1000 + 100);
        });

        video.addEventListener('error', reject);
    });
}

// Compresse la vidéo jusqu'à ce qu'elle soit sous maxKo (boucle avec bitrates décroissants)
async function compressVideoUntilUnderMaxKo(blob, maxKo, onProgress) {
    if (blob.size <= maxKo * 1024) return blob;
    const bitrates = [80000, 60000, 50000, 40000, 30000, 25000, 20000, 15000];
    let current = blob;
    for (let i = 0; i < bitrates.length; i++) {
        if (current.size <= maxKo * 1024) return current;
        onProgress && onProgress((i / bitrates.length) * 90);
        const file = new File([current], 'temp.webm', { type: blob.type });
        const vid = document.createElement('video');
        vid.src = URL.createObjectURL(file);
        vid.muted = true;
        await new Promise((res, rej) => { vid.onloadedmetadata = res; vid.onerror = rej; });
        const dur = Math.min(vid.duration, 30);
        URL.revokeObjectURL(vid.src);
        current = await trimVideo(file, dur, () => {}, bitrates[i]);
        if (current.size <= maxKo * 1024) return current;
    }
    onProgress && onProgress(100);
    return current;
}

// Gestionnaire pour le bouton de suppression
videoClear?.addEventListener('click', () => {
    videoInput.value = '';
    videoPrev.pause();
    videoPrev.removeAttribute('src');
    updateVideoPreviewDisplay(false);
    if (videoPrevW) videoPrevW.style.display = '';
    if (videoURL) URL.revokeObjectURL(videoURL);
    videoURL = null;
    processedVideoBlob = null;
    videoInfo.textContent = '';
    document.getElementById('videoProcess').style.display = 'none';
    if (document.getElementById('videoRemoved')) $('#videoRemoved').val('1');
});

// Boutons vidéo : Galerie (fichier) et Caméra (enregistrement)
// Délégation sur document pour couvrir editIframe (peut être caché au chargement)
document.addEventListener('click', (e) => {
    const vg = e.target.closest('#videoGallery');
    const vc = e.target.closest('#videoCamera');
    if (vg) {
        e.preventDefault();
        e.stopPropagation();
        const vi = document.getElementById('videoInput');
        if (vi) vi.click();
    }
    if (vc) {
        e.preventDefault();
        e.stopPropagation();
        openVideoRecordModal();
    }
});

// Enregistrement vidéo avec caméra (son inclus)
let videoRecordStream = null;
let videoRecordRecorder = null;
let videoRecordChunks = [];

function openVideoRecordModal() {
    const modal = document.getElementById('videoRecordModal');
    if (!modal) return;
    document.body.classList.add('video-modal-open');
    const modalInstance = new bootstrap.Modal(modal);
    modal.addEventListener('shown.bs.modal', function onShown() {
        modal.removeEventListener('shown.bs.modal', onShown);
        startVideoRecord();
        // Attacher les handlers directement aux boutons (fiabilité maximale)
        const startBtn = document.getElementById('videoRecordStart');
        const stopBtn = document.getElementById('videoRecordStop');
        const cancelBtns = modal.querySelectorAll('[data-bs-dismiss="modal"], .btn-close');
        const handleStart = (ev) => { ev.preventDefault(); ev.stopPropagation(); handleVideoRecordStart(); };
        const handleStop = (ev) => {
            ev.preventDefault(); ev.stopPropagation();
            if (videoRecordRecorder && videoRecordRecorder.state !== 'inactive') videoRecordRecorder.stop();
            const iv = stopBtn?._recordInterval;
            if (iv) clearInterval(iv);
        };
        const handleCancel = (ev) => {
            ev.preventDefault(); ev.stopPropagation();
            stopVideoRecord();
            modalInstance.hide();
        };
        const evType = 'click';
        startBtn?.addEventListener(evType, handleStart);
        stopBtn?.addEventListener(evType, handleStop);
        cancelBtns.forEach(btn => btn.addEventListener(evType, handleCancel));
        modal.addEventListener('hidden.bs.modal', function onHidden() {
            modal.removeEventListener('hidden.bs.modal', onHidden);
            startBtn?.removeEventListener('click', handleStart);
            stopBtn?.removeEventListener('click', handleStop);
            cancelBtns.forEach(btn => btn.removeEventListener('click', handleCancel));
            stopVideoRecord();
            document.body.classList.remove('video-modal-open');
        }, { once: true });
    }, { once: true });
    modal.addEventListener('hidden.bs.modal', () => document.body.classList.remove('video-modal-open'), { once: true });
    modalInstance.show();
}

async function startVideoRecord() {
    const preview = document.getElementById('videoRecordPreview');
    const errDiv = document.getElementById('videoRecordError');
    const startBtn = document.getElementById('videoRecordStart');
    const stopBtn = document.getElementById('videoRecordStop');
    if (startBtn) { startBtn.disabled = true; startBtn.style.display = 'inline-block'; }
    if (stopBtn) stopBtn.style.display = 'none';
    errDiv.style.display = 'none';
    try {
        videoRecordStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: true });
        preview.srcObject = videoRecordStream;
        preview.muted = true;
        await preview.play();
        if (startBtn) startBtn.disabled = false;
    } catch (e) {
        errDiv.textContent = 'Impossible d\'accéder à la caméra/micro. ' + (e.message || '');
        errDiv.style.display = 'block';
        if (startBtn) startBtn.disabled = false;
    }
}

function stopVideoRecord() {
    if (videoRecordStream) {
        videoRecordStream.getTracks().forEach(t => t.stop());
        videoRecordStream = null;
    }
    const preview = document.getElementById('videoRecordPreview');
    if (preview) preview.srcObject = null;
}

function handleVideoRecordStart() {
    const preview = document.getElementById('videoRecordPreview');
    const startBtn = document.getElementById('videoRecordStart');
    const stopBtn = document.getElementById('videoRecordStop');
    const timerEl = document.getElementById('videoRecordTimer');
    if (!videoRecordStream || !preview?.srcObject) {
        const errDiv = document.getElementById('videoRecordError');
        if (errDiv) {
            errDiv.textContent = 'Caméra non prête. Attendez quelques secondes que la prévisualisation s\'affiche.';
            errDiv.style.display = 'block';
            setTimeout(() => { errDiv.style.display = 'none'; }, 3000);
        }
        return;
    }
    videoRecordChunks = [];
    const options = { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: 180000, audioBitsPerSecond: 64000 };
    if (!MediaRecorder.isTypeSupported(options.mimeType)) {
        options.mimeType = 'video/webm';
    }
    videoRecordRecorder = new MediaRecorder(videoRecordStream, options);
    videoRecordRecorder.ondataavailable = (e) => { if (e.data.size > 0) videoRecordChunks.push(e.data); };
    videoRecordRecorder.onstop = () => {
        const blob = new Blob(videoRecordChunks, { type: 'video/webm' });
        if (blob.size > 0) {
            processedVideoBlob = blob;
            if (videoURL) URL.revokeObjectURL(videoURL);
            videoURL = URL.createObjectURL(blob);
            videoPrev.src = videoURL;
            updateVideoPreviewDisplay(true);
            videoInfo.textContent = 'Vidéo enregistrée (' + Math.round(blob.size / 1024) + ' Ko)';
            if (document.getElementById('videoRemoved')) $('#videoRemoved').val('0');
        }
        stopVideoRecord();
        bootstrap.Modal.getInstance(document.getElementById('videoRecordModal'))?.hide();
    };
    videoRecordRecorder.start();
    if (startBtn) startBtn.style.display = 'none';
    if (stopBtn) stopBtn.style.display = 'inline-block';
    let sec = 0;
    const maxSec = 30;
    const iv = setInterval(() => {
        sec++;
        if (timerEl) timerEl.textContent = Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') + ' / 0:' + maxSec;
        if (sec >= maxSec) {
            clearInterval(iv);
            document.getElementById('videoRecordStop')?.click();
        }
    }, 1000);
    if (stopBtn) stopBtn._recordInterval = iv;
}

// Lors de la soumission du formulaire, utiliser processedVideoBlob au lieu du fichier original
// Exemple :
// formData.append('video', processedVideoBlob || videoInput.files[0], 'video.webm');

// Video clear
/*videoClear.addEventListener('click', () => {
    videoInput.value = '';
    videoInfo.textContent = '';
    videoPrev.pause?.();
    videoPrev.removeAttribute('src');
    videoPrevW.style.display = 'none';
    if (videoURL) { revoke(videoURL); videoURL = null; }
});*/
/////////////////////////////////////SON & VIDEO/////////////////////////////////
//////////////////////////////////////////////////////////////////////






// ==============================
// BIND D’UN PICKER
// ==============================

function bindPicker(i) {
    const { file, trig, reset, gallery, camera } = els(i);
    if (!file || !trig || !reset) return;

    // Clic sur la zone principale : ouvre le sélecteur de fichier si pas d'image, ou pour changer
    trig.addEventListener('click', (e) => {
        if (!trig.classList.contains('has-image')) {
            e.preventDefault();
            file.click();
        }
    });

    // Bouton Galerie (fichier)
    if (gallery) {
        gallery.addEventListener('click', (e) => { e.preventDefault(); file.click(); });
    }

    // Bouton Caméra
    if (camera) {
        camera.addEventListener('click', (e) => { e.preventDefault(); openCamera(i); });
    }

    // Reset bouton
    reset.addEventListener('click', () => resetImage(i));

    // Changement de fichier depuis galerie
    file.addEventListener('change', async () => {
        const f = file.files?.[0];
        await processImageFile(f, i);
    });

    // Init visuelle
    resetImage(i);
}
// Gestion de la caméra
function openCamera(imageIndex) {
    currentCameraImageIndex = imageIndex;
    const modal = new bootstrap.Modal(document.getElementById('cameraModal'));
    modal.show();

    // Attendre que le modal soit affiché
    document.getElementById('cameraModal').addEventListener('shown.bs.modal', startCamera, { once: true });
    document.getElementById('cameraModal').addEventListener('hidden.bs.modal', stopCamera, { once: true });
}
function showCameraView() {
    document.getElementById('cameraView').style.display = 'block';
    document.getElementById('cropView').style.display = 'none';
    document.getElementById('cameraButtons').style.display = 'block';
    document.getElementById('cropButtons').style.display = 'none';
}
function showCropView() {
    document.getElementById('cameraView').style.display = 'none';
    document.getElementById('cropView').style.display = 'block';
    document.getElementById('cameraButtons').style.display = 'none';
    document.getElementById('cropButtons').style.display = 'block';
}
async function startCamera() {
    const video = document.getElementById('cameraVideo');
    const errorDiv = document.getElementById('cameraError');

    errorDiv.style.display = 'none';

    try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: 'environment',
                width: { ideal: 1280 },
                height: { ideal: 720 }
            }
        });

        video.srcObject = cameraStream;
        await video.play();
    } catch (error) {
        console.error('Erreur caméra:', error);
        errorDiv.textContent = 'Impossible d\'accéder à la caméra. Vérifiez les permissions.';
        errorDiv.style.display = 'block';
    }
}
function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    const video = document.getElementById('cameraVideo');
    video.srcObject = null;
}
function cleanupCamera() {
    stopCamera();
    destroyCropper();
    capturedImageBlob = null;
}

function destroyCropper() {
    if (cropper) {
        cropper.destroy();
        cropper = null;
    }
}
async function capturePhoto() {
    const video = document.getElementById('cameraVideo');
    const canvas = document.getElementById('cameraCanvas');
    const ctx = canvas.getContext('2d');

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0);

    return new Promise((resolve) => {
        canvas.toBlob((blob) => {
            resolve(blob);
        }, 'image/jpeg', 0.95);
    });
}
function initializeCropper(imageBlob) {
    const cropImage = document.getElementById('cropImage');
    const url = URL.createObjectURL(imageBlob);

    cropImage.src = url;

    // Détruire l'ancien cropper si existe
    destroyCropper();

    // Initialiser Cropper.js
    cropper = new Cropper(cropImage, {
        viewMode: 1,
        dragMode: 'move',
        aspectRatio: NaN, // Ratio libre
        autoCropArea: 1,
        restore: false,
        guides: true,
        center: true,
        highlight: true,
        cropBoxMovable: true,
        cropBoxResizable: true,
        toggleDragModeOnDblclick: false,
        responsive: true,
        background: false,
        modal: true,
        minCropBoxWidth: 50,
        minCropBoxHeight: 50
    });
}
async function getCroppedImage() {
    return new Promise((resolve) => {
        const canvas = cropper.getCroppedCanvas({
            maxWidth: 4096,
            maxHeight: 4096,
            fillColor: '#fff',
            imageSmoothingEnabled: true,
            imageSmoothingQuality: 'high'
        });

        canvas.toBlob((blob) => {
            const file = new File([blob], `camera_cropped_${Date.now()}.jpg`, { type: 'image/jpeg' });
            resolve(file);
        }, 'image/jpeg', 0.95);
    });
}
// Event listener pour le bouton de capture
document.getElementById('captureBtn').addEventListener('click', async () => {
    const photoBlob = await capturePhoto();
    capturedImageBlob = photoBlob;

    // Arrêter la caméra
    stopCamera();

    // Afficher la vue de rognage
    showCropView();

    // Initialiser le cropper
    initializeCropper(photoBlob);
});
document.getElementById('backToCameraBtn').addEventListener('click', () => {
    destroyCropper();
    showCameraView();
    startCamera();
});
document.getElementById('confirmCropBtn').addEventListener('click', async () => {
    if (!cropper || currentCameraImageIndex === null) return;

    // Obtenir l'image rognée
    const croppedFile = await getCroppedImage();

    // Traiter l'image
    await processImageFile(croppedFile, currentCameraImageIndex);

    // Fermer le modal
    const modal = bootstrap.Modal.getInstance(document.getElementById('cameraModal'));
    modal.hide();
});

document.getElementById('rotateLeftBtn').addEventListener('click', () => {
    if (cropper) {
        cropper.rotate(-90);
    }
});

document.getElementById('rotateRightBtn').addEventListener('click', () => {
    if (cropper) {
        cropper.rotate(90);
    }
});

document.getElementById('resetCropBtn').addEventListener('click', () => {
    if (cropper) {
        cropper.reset();
    }
});

// Initialiser les pickers au chargement
document.addEventListener('DOMContentLoaded', () => {
    for (let i = 1; i <= 4; i++) {
        bindPicker(i);
    }
    // Barre d'outils Description (rich text) - mousedown pour garder la sélection
    const descToolbar = document.getElementById('descriptionToolbar');
    const condEditor = document.getElementById('conditionEditor');
    const descFontSize = document.getElementById('descFontSize');
    const descColor = document.getElementById('descColor');
    const condHidden = document.getElementById('condition');
    if (descToolbar && condEditor) {
        function syncConditionToHidden() {
            if (condHidden) condHidden.value = condEditor.innerHTML || '';
        }
        function applyFormat(cmd, value) {
            // Garder le focus/sélection : ne pas appeler focus() si l'éditeur a déjà le focus
            if (!condEditor.contains(document.activeElement) && document.activeElement !== condEditor) {
                condEditor.focus();
            }
            const sel = window.getSelection();
            if (sel.rangeCount === 0 && sel.anchorNode && condEditor.contains(sel.anchorNode)) {
                const range = document.createRange();
                range.selectNodeContents(condEditor);
                range.collapse(true);
                sel.removeAllRanges();
                sel.addRange(range);
            }
            document.execCommand(cmd, false, value || null);
            condEditor.focus();
            syncConditionToHidden();
        }
        descToolbar.querySelectorAll('[data-cmd]').forEach(btn => {
            btn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                applyFormat(btn.dataset.cmd);
            });
        });
        if (descFontSize) descFontSize.addEventListener('change', () => {
            applyFormat('fontSize', descFontSize.value);
        });
        if (descColor) descColor.addEventListener('input', () => {
            applyFormat('foreColor', descColor.value);
        });
        condEditor.addEventListener('input', syncConditionToHidden);
        condEditor.addEventListener('blur', syncConditionToHidden);
        condEditor.addEventListener('paste', () => setTimeout(syncConditionToHidden, 0));
    }
});
/*document.addEventListener('DOMContentLoaded', () => {
    for (let i = 1; i <= 4; i++) {
        bindPicker(i);
    }
});*/
// ==============================
// PAGINATION (groupe de 4 pickers)
// ==============================
// Remplit les 4 pickers visibles avec la "page" courante de productImages
function renderPickersFromPage() {
    const total = productImages.length;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (galleryPage > pages) galleryPage = pages;
    const start = (galleryPage - 1) * PAGE_SIZE;

    // Pour chaque slot 1..4, montrer l'image de la page si existe, sinon reset
    PICKERS.forEach((i, offset) => {
        const idx = start + offset;
        if (idx < total) {
            setPreviewFromSrc(i, productImages[idx]); // preview depuis URL existante
            // important : vider le file input pour signifier "image liée" (pas uploadée)
            const { file, hid } = els(i);
            if (file) file.value = '';
            if (hid) hid.value = '0';
        } else {
            resetImage(i);
        }
    });

    // Met à jour un éventuel label de page si tu en as un (#imgPageInfo)
    const $info = document.getElementById('imgPageInfo');
    if ($info) $info.textContent = `Page ${galleryPage}/${pages} — ${total} image(s)`;
}

// Callbacks pour des boutons Prev/Next si présents (#imgPrev / #imgNext)
function bindPaginationControls() {
    const btnPrev = document.getElementById('imgPrev');
    const btnNext = document.getElementById('imgNext');
    const total = productImages.length;

    if (btnPrev) {
        btnPrev.addEventListener('click', () => {
            const pages = Math.max(1, Math.ceil(Math.max(1, productImages.length) / PAGE_SIZE));
            if (galleryPage > 1) {
                galleryPage--;
                renderPickersFromPage();
            }
        });
    }
    if (btnNext) {
        btnNext.addEventListener('click', () => {
            const pages = Math.max(1, Math.ceil(Math.max(1, productImages.length) / PAGE_SIZE));
            if (galleryPage < pages) {
                galleryPage++;
                renderPickersFromPage();
            }
        });
    }
}

// ==============================
// INIT
// ==============================
(function initImagePickers() {
    // Binder les 4 pickers
    PICKERS.forEach(bindPicker);

    // Binder pagination (si tu as ajouté les boutons)
    bindPaginationControls();

    // Premier rendu de page (montre les images existantes si productImages[] rempli)
    renderPickersFromPage();
})();


// Ton openEditIframe refactoré ----------------------------
function openEditIframe(btn) {
    const $row = $(btn).closest("tr");
    ligneActive = $row;

    document.getElementById('titleProd').textContent = "Edit Product";
    const cells = $row.children("td");

    // Champs texte
    $('#editId').val(cells.eq(0).text().trim());
    $('#productBarcode').val(cells.eq(1).text().trim());
    $('#reference').val(cells.eq(2).text().trim());
    $('#productName').val(cells.eq(3).text().trim());
    const condVal = cells.eq(4).html() || cells.eq(4).text().trim();
    $('#condition').val(condVal);
    const condEditor = document.getElementById('conditionEditor');
    if (condEditor) condEditor.innerHTML = condVal || '';
    $('#productPrice').val(cells.eq(5).text().trim());
    $('#productWeight').val(cells.eq(6).text().trim());
    $('#categorieChoix_next').val(cells.eq(14).text().trim()).trigger('change');
    if (cells.eq(15).text().trim() == 1) {
        $("#defaultCheck1Shop").prop('checked', true);
    } else {
        $("#defaultCheck1Shop").prop('checked', false);
    }
    // Reset flags images
    $('#imgRemoved1, #imgRemoved2, #imgRemoved3, #imgRemoved4, #audioRemoved, #videoRemoved').val('1');
    $('#audioRemoved, #videoRemoved').val('0');
    ['#productImage1', '#productImage2', '#productImage3', '#productImage4']
        .forEach(sel => { const el = document.querySelector(sel); if (el) el.value = ''; });

    // Prévisualisations images (si tu utilises getCellImageSrcAt)
    const src1 = getCellImageSrcAt($row, 8);
    const src2 = getCellImageSrcAt($row, 9);
    const src3 = getCellImageSrcAt($row, 10);
    const src4 = getCellImageSrcAt($row, 11);
    setPreviewFromSrc(1, src1 || "");
    setPreviewFromSrc(2, src2 || "");
    setPreviewFromSrc(3, src3 || "");
    setPreviewFromSrc(4, src4 || "");

    // Nettoyer erreurs UI
    $('.erreur').text('');
    ['#imgError1', '#imgError2', '#imgError3', '#imgError4'].forEach(id => $(id).text(''));

    // ------- AUDIO -------
    const audioCell = $row.find('td[data-audio]');
    const audioSrc = (audioCell.length ? (audioCell.attr('data-audio') || "") : "").toString();
    if (audioSrc) {
        const audioInput = document.getElementById('audioInput');
        const audioPrevW = document.getElementById('audioPreviewWrap');
        const audioPrev = document.getElementById('audioPreview');
        if (audioInput) audioInput.value = '';
        if (audioPrev) { audioPrev.src = audioSrc; audioPrev.load(); }
        if (audioPrevW) audioPrevW.style.display = 'block';
    }

    // ------- VIDEO -------
    const videoCell = $row.find('td[data-video]');
    const videoSrc = (videoCell.length ? (videoCell.attr('data-video') || "") : "").toString();

    const videoInput = document.getElementById('videoInput');
    const videoPrevW = document.getElementById('videoPreviewWrap');
    const videoPrev = document.getElementById('videoPreview');

    if (videoInput) videoInput.value = ''; // on ne peut pas pré-remplir le file input

    if (videoSrc) {
        if (videoPrev) {
            videoPrev.src = videoSrc;
            videoPrev.load();
        }
        updateVideoPreviewDisplay(true);
    } else {
        if (videoPrev) videoPrev.removeAttribute('src');
        updateVideoPreviewDisplay(false);
    }

    $('#videoClear').off('click').on('click', function () {
        if (videoPrev) {
            videoPrev.pause();
            videoPrev.removeAttribute('src');
            videoPrev.load();
        }
        updateVideoPreviewDisplay(false);
        if (document.getElementById('videoRemoved')) $('#videoRemoved').val('1');
    });

    // Affiche la modale
    $('#overlay').show();
    $('#editIframe').addClass('show');
}

/*function els(i) {
    return {
        file: document.getElementById(`productImage${i}`),
        trig: document.getElementById(`imgTrigger${i}`),
        prev: document.getElementById(`imgPreview${i}`),
        err: document.getElementById(`imgError${i}`),
        info: document.getElementById(`imgInfo${i}`),
        reset: document.getElementById(`imgReset${i}`),
        hid: document.getElementById(`imgRemoved${i}`)
    };
}*/
function fileUrlToWindowsPath(fileUrl) {
    if (!fileUrl) return "";

    // Si on nous donne déjà un chemin Windows, on normalise juste
    if (/^[a-zA-Z]:[\\/]/.test(fileUrl) || /^\\\\/.test(fileUrl)) {
        return fileUrl.replace(/\//g, "\\");
    }

    // Essaye via l'API URL
    try {
        const u = new URL(fileUrl);
        if (u.protocol !== "file:") return fileUrl;

        // Cas UNC: file://server/share/path → \\server\share\path
        if (u.hostname) {
            const unc = "\\\\" + u.hostname + decodeURIComponent(u.pathname).replace(/\//g, "\\");
            return unc;
        }

        // Cas local: file:///C:/dir/file → C:\dir\file
        let p = decodeURIComponent(u.pathname); // "/C:/dir/file"
        if (p.startsWith("/")) p = p.slice(1);  // "C:/dir/file"
        return p.replace(/\//g, "\\");          // "C:\dir\file"
    } catch {
        // fallback simple (si ce n’est pas une URL valide)
        return fileUrl.replace(/^file:[/\\]+/i, "").replace(/\//g, "\\");
    }
}


// Bouton "Retirer l’image"
/*$reset.addEventListener('click', () => {
    resetImage();
});*/

// Gestion du choix fichier (ta logique existante) ----------

//Depense
function openEditIframeDepense(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    document.getElementById('titleDepense').textContent = "Edit Expense";
    const cells = row.find("td");
    $('#editIdDep').val(cells.eq(0).text());
    $('#categorieAdd').val(cells.eq(6).text()).trigger('change');
    $('#nature').val(cells.eq(2).text());
    $('#montant').val(cells.eq(3).text());
    document.getElementById('dateDep').value = afficherDateyyyyMMdd(cells.eq(4).text());
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeDepense').addClass('show');
}
//Categorie
function openEditIframeCategorie(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    document.getElementById('titleCategorieProduct').textContent = "Edit category";
    const cells = row.find("td");
    $('#editIdCate').val(cells.eq(0).text());
    $('#libelleCat').val(cells.eq(1).text());

    $('.erreur').text('');
    $('#overlayCat').show();             // afficher l’overlay
    $('#CategorieModalAddEdit').addClass('show');
}
//Categorie
function openEditIframeCategorieProd(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    document.getElementById('titleCategorie').textContent = "Edit category";
    const cells = row.find("td");
    $('#editIdCateProduct').val(cells.eq(0).text());
    $('#libelleCatProd').val(cells.eq(1).text());

    $('.erreur').text('');
    $('#overlayCat').show();             // afficher l’overlay
    $('#CategorieModalAddEditProduit').addClass('show');
}
//Client
function openEditIframeClient(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    document.getElementById('titleCl').textContent = "Edit Customer";
    const cells = row.find("td");
    $('#editIdCl').val(cells.eq(0).text());
    $('#nomComplet').val(cells.eq(1).text());
    if (typeof buildPhoneCountrySelect === 'function') buildPhoneCountrySelect('phoneCountryCode', '+221');
    if (typeof setPhoneFromStored === 'function') setPhoneFromStored(cells.eq(2).text(), 'phoneCountryCode', 'phone');
    else $('#phone').val(cells.eq(2).text());
    $('#adresse').val(cells.eq(3).text());
    $('#observation').val(cells.eq(5).text());
    $('#email').val(cells.eq(6).text());

    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeClient').addClass('show');
}
function openEditIframeFourn(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    document.getElementById('titleFourn').textContent = "Edit Supplier";
    const cells = row.find("td");
    $('#editIdFourn').val(cells.eq(0).text());
    $('#nomCompletF').val(cells.eq(1).text());
    if (typeof buildPhoneCountrySelect === 'function') buildPhoneCountrySelect('phoneFCountryCode', '+221');
    if (typeof setPhoneFromStored === 'function') setPhoneFromStored(cells.eq(2).text(), 'phoneFCountryCode', 'phoneF');
    else $('#phoneF').val(cells.eq(2).text());
    $('#adresseF').val(cells.eq(3).text());

    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeFournisseur').addClass('show');
}
function SupIframe(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deleteProdId").val(cells.eq(0).text());
    $("#deleteProdMsg").html("Do you want to delete Article :<strong>" + cells.eq(3).text() + "</strong>");

    $('#overlay').show();             // afficher l’overlay
    $('#deleteProdModal').addClass('show');
}
function SupIframeDepense(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deleteDepId").val(cells.eq(0).text());
    $("#deleteProdMsgDep").html("Deletion of expenses :<strong>" + cells.eq(2).text() + "</strong>");

    $('#overlay').show();             // afficher l’overlay
    $('#deleteDepenseModal').addClass('show');
}
function SupIframeFourn(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deleteFournId").val(cells.eq(0).text());
    $("#deleteProdMsgFourn").html("Do you want to delete Supplier :<strong>" + cells.eq(1).text() + "</strong>");

    $('#overlay').show();             // afficher l’overlay
    $('#deleteProdModalFourn').addClass('show');
}
function SupIframeClient(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deleteClId").val(cells.eq(0).text());
    $("#deleteProdMsgCl").html("Do you want to delete Customer :<strong>" + cells.eq(1).text() + "</strong>");

    $('#overlay').show();             // afficher l’overlay
    $('#deleteProdModalCl').addClass('show');
}
function AjourCategorie(btn) {
    document.getElementById('titleCategorie').textContent = "Add category";
    resetCategorie();
    $('#overlayCat').show();             // afficher l’overlay
    $('#CategorieModalAddEdit').addClass('show');
}
function AjourCategorieProduit(btn) {
    document.getElementById('titleCategorieProduct').textContent = "Add category";
    //resetCategorie();
    $('#overlayCat').show();             // afficher l’overlay
    $('#CategorieModalAddEditProduit').addClass('show');
}
function fermerEditCatIframe() {
    $('#CategorieModalAddEdit').removeClass('show');
    $('#overlayCat').hide();             // cacher l’overlay
}
function fermerEditCatIframeProd() {
    $('#CategorieModalAddEditProduit').removeClass('show');
    $('#overlayCat').hide();             // cacher l’overlay
}
function SupIframeCategorie(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deleteCatId").val(cells.eq(0).text());
    $("#deleteProdMsgCat").html("Do you want to delete Category :<strong>" + cells.eq(1).text() + "</strong>");

    $('#overlayCat').show();             // afficher l’overlay
    $('#deleteCategorieModal').addClass('show');
}
function SupIframeCategorieProd(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deleteCatIdProd").val(cells.eq(0).text());
    $("#deleteProdMsgCatProd").html("Do you want to delete Category :<strong>" + cells.eq(1).text() + "</strong>");

    $('#overlayCat').show();             // afficher l’overlay
    $('#deleteCategorieModalProd').addClass('show');
}

function fermerEditIframe() {
    $('#editIframe').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
    for (var i = 1; i <= 4; i++) {
        resetImage(i);
    }
    $("#audioClear").click();
    $("#videoClear").click();
}
function fermerSupCatIframe() {
    $('#deleteCategorieModal').removeClass('show');
    $('#overlayCat').hide();             // cacher l’overlay
}
function fermerSupCatIframeProd() {
    $('#deleteCategorieModalProd').removeClass('show');
    $('#overlayCat').hide();             // cacher l’overlay
}
function fermerSupDepenseIframe() {
    $('#deleteDepenseModal').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}
function fermerEditDepIframe() {
    $('#editIframeDepense').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}

function fermerEditIframeClient() {
    $('#editIframeClient').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}

function fermerEditIframeFourn() {
    $('#editIframeFournisseur').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}
function fermerSupIframe() {
    $('#deleteProdModal').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
    document.getElementById('bloquerSup').textContent = "";
}
function fermerSupIframeFournisseur() {
    $('#deleteProdModalFourn').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
    document.getElementById('bloquerSupFourn').textContent = "";
}
function fermerSupIframeCl() {
    $('#deleteProdModalCl').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
    document.getElementById('bloquerSupCl').textContent = "";
}
function afficherDateyyyyMMdd(date) {
    const [day, month, year] = date.split("-");
    const formatDate = `${year}-${month}-${day}`;
    return formatDate;
}
function filterDepense() {
    var isAllValid = true;
    var dateDebut = $("#Datedebut").val();
    var dateFin = $("#DateFin").val();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateDebut)) {
        isAllValid = false;
        $("#Datedebut").siblings('span.erreur').html('Invalide.').css('display', 'block');
    } else {
        const [yearStr, monthStr, dayStr] = dateDebut.split("-");
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const day = parseInt(dayStr, 10);

        if (month < 1 || month > 12) {
            isAllValid = false;
            $("#Datedebut").siblings('span.erreur').html('Mois invalide (valeur entre 1 et 12 attendue).').css('display', 'block');
        } else if (day < 1 || day > 31) {
            isAllValid = false;
            $("#Datedebut").siblings('span.erreur').html('Jour invalide (valeur entre 1 et 31 attendue).').css('display', 'block');
        } else {
            const date = new Date(year, month - 1, day);
            if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
                if (month === 2 && day === 29) {
                    isAllValid = false;
                    $("#Datedebut").siblings('span.erreur').html(`L'année ${year} n'est pas bissextile.`).css('display', 'block');
                } else {
                    isAllValid = false;
                    $("#Datedebut").siblings('span.erreur').html(`${monthStr}/${year} ne dispose pas de ${day} jours.`).css('display', 'block');
                }
            }
        }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFin)) {
        isAllValid = false;
        $("#DateFin").siblings('span.erreur').html('Invalide').css('display', 'block');
        //$("#fin").siblings('span.erreur').html('Format attendu : yyyy-MM-dd.').css('display', 'block');
    } else {
        const [yearStr, monthStr, dayStr] = dateFin.split("-");
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const day = parseInt(dayStr, 10);

        if (month < 1 || month > 12) {
            isAllValid = false;
            $("#DateFin").siblings('span.erreur').html('Mois invalide (valeur entre 1 et 12 attendue).').css('display', 'block');
        } else if (day < 1 || day > 31) {
            isAllValid = false;
            $("#DateFin").siblings('span.erreur').html('Jour invalide (valeur entre 1 et 31 attendue).').css('display', 'block');
        } else {
            const date = new Date(year, month - 1, day);
            if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
                if (month === 2 && day === 29) {
                    isAllValid = false;
                    $("#DateFin").siblings('span.erreur').html(`L'année ${year} n'est pas bissextile.`).css('display', 'block');
                } else {
                    isAllValid = false;
                    $("#DateFin").siblings('span.erreur').html(`${monthStr}/${year} ne dispose pas de ${day} jours.`).css('display', 'block');
                }
            }
        }
    }

    if ((/^\d{4}-\d{2}-\d{2}$/.test(dateDebut)) && (/^\d{4}-\d{2}-\d{2}$/.test(dateFin))) {

        const startDate = document.getElementById('Datedebut').value;
        const endDate = document.getElementById('DateFin').value;
        const resultElement = document.getElementById('messageStruct');
        const start = new Date(startDate);
        const end = new Date(endDate);

        const yearCloture = endDate.split('-')[0];
        // Vérifier si l'année a 4 caractères
        if (yearCloture.length === 4 && !isNaN(yearCloture)) {
            resultElement.textContent = '';
            if (end < start) {
                isAllValid = false;
                resultElement.textContent = 'La date fin doit être supérieure ou égale à la date début.';
            }
        }

    }
    if (isAllValid) {
        GetDepense();
    }
}
function EnregistrerModifCategorieProd() {
    var isAllValid = true;
    var idCat = $("#editIdCateProduct").val();
    var libelle = $("#libelleCatProd").val();
    if (libelle.trim() == '') {
        isAllValid = false;
        $("#libelleCatProd").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
    }
    if (isAllValid) {
        const objData = {
            id: idCat,
            libelle: libelle,
        }

        document.getElementById('EnregistrerModifCategorieProd').disabled = true;
        document.getElementById('fermerEditCatIframeProd').disabled = true;
        $.ajax({
            url: "/CRUD/Add_EditCategorieProduct",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(objData),
            success: function (data) {
                if (data.success == true) {
                    $('.alert_Param').removeClass("hide").addClass("show showAlert");
                    $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                    GetCategorieProduit();
                    if (idCat == "") {
                        //resetCategorie();
                        $("#libelleCatProd").val('');
                        setTimeout(function () {
                            $('.alert_Param').addClass("hide").removeClass("show");
                        }, 2500)
                    } else {
                        setTimeout(function () {
                            $('.alert_Param').addClass("hide").removeClass("show");
                            fermerEditCatIframeProd();
                        }, 2500);
                    }
                }
                document.getElementById('EnregistrerModifCategorieProd').disabled = false;
                document.getElementById('fermerEditCatIframeProd').disabled = false;
            },
            error: function (error) {
                alert("Erreur lors de l'envoi des données.");
                console.error(error);
            }
        });
    }
}
function EnregistrerModifCategorie() {
    var isAllValid = true;
    var idCat = $("#editIdCate").val();
    var libelle = $("#libelleCat").val();
    if (libelle.trim() == '') {
        isAllValid = false;
        $("#libelleCat").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
    }
    if (isAllValid) {
        const objData = {
            id: idCat,
            libelle: libelle,
        }

        document.getElementById('SaveCat').disabled = true;
        document.getElementById('CloseCat').disabled = true;
        $.ajax({
            url: "/CRUD/Add_EditCategorie",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(objData),
            success: function (data) {
                if (data.success == true) {
                    $('.alert_Param').removeClass("hide").addClass("show showAlert");
                    $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                    GetCategorie();
                    if (idCat == "") {
                        resetCategorie();
                        setTimeout(function () {
                            $('.alert_Param').addClass("hide").removeClass("show");
                        }, 2500)
                    } else {
                        setTimeout(function () {
                            $('.alert_Param').addClass("hide").removeClass("show");
                            fermerEditCatIframe();
                        }, 2500);
                    }
                }
                document.getElementById('SaveCat').disabled = false;
                document.getElementById('CloseCat').disabled = false;
            },
            error: function (error) {
                alert("Erreur lors de l'envoi des données.");
                console.error(error);
            }
        });
    }
}
function EnregistrerModifDep() {
    var isAllValid = true;
    var idDep = $("#editIdDep").val();
    var categorie = $("#categorieAdd").val();
    var nature = $("#nature").val();
    var montant = $("#montant").val().replace(/\s/g, '');
    var dateDep = $("#dateDep").val();
    if (categorie == "0") {
        isAllValid = false;
        $("#categorieAdd").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
    }
    if (nature.trim() == "") {
        isAllValid = false;
        $("#nature").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
    }
    if (montant.trim() == "" || montant == "0") {
        isAllValid = false;
        $("#montant").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateDep)) {
        isAllValid = false;
        $("#dateDep").siblings('span.erreur').html('Invalide.').css('display', 'block');
    } else {
        const [yearStr, monthStr, dayStr] = dateDep.split("-");
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const day = parseInt(dayStr, 10);

        if (month < 1 || month > 12) {
            isAllValid = false;
            $("#dateDep").siblings('span.erreur').html('Mois invalide (valeur entre 1 et 12 attendue).').css('display', 'block');
        } else if (day < 1 || day > 31) {
            isAllValid = false;
            $("#dateDep").siblings('span.erreur').html('Jour invalide (valeur entre 1 et 31 attendue).').css('display', 'block');
        } else {
            const date = new Date(year, month - 1, day);
            if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
                if (month === 2 && day === 29) {
                    isAllValid = false;
                    $("#dateDep").siblings('span.erreur').html(`L'année ${year} n'est pas bissextile.`).css('display', 'block');
                } else {
                    isAllValid = false;
                    $("#dateDep").siblings('span.erreur').html(`${monthStr}/${year} ne dispose pas de ${day} jours.`).css('display', 'block');
                }
            }
        }
    }
    if (isAllValid) {
        const objData = {
            id: idDep,
            libelle: nature,
            OrderDate: dateDep,
            categorie: categorie,
            montantVerse: montant
        }
        document.getElementById('SaveDep').disabled = true;
        document.getElementById('CloseDep').disabled = true;
        $.ajax({
            url: "/CRUD/Add_EditDepense",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(objData),
            success: function (data) {
                if (data.success == true) {
                    $('.alert_Param').removeClass("hide").addClass("show showAlert");
                    $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                    GetDepense();
                    if (idDep == "") {
                        resetDepense();
                        setTimeout(function () {
                            $('.alert_Param').addClass("hide").removeClass("show");
                        }, 2500)
                    } else {
                        setTimeout(function () {
                            $('.alert_Param').addClass("hide").removeClass("show");
                            fermerEditDepIframe();
                        }, 2500);
                    }
                }
                document.getElementById('SaveDep').disabled = false;
                document.getElementById('CloseDep').disabled = false;
            },
            error: function (error) {
                alert("Erreur lors de l'envoi des données.");
                console.error(error);
            }
        });
    }
}
// Compresse une image si > maxKo pour éviter erreur 413
async function compressImageIfNeeded(file, maxKo) {
    if (!file || !file.type.startsWith('image/')) return file;
    if (file.size <= (maxKo || 300) * 1024) return file;
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const maxW = 640;
            let w = img.width, h = img.height;
            if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            canvas.toBlob((blob) => {
                resolve(blob ? new File([blob], file.name, { type: 'image/jpeg' }) : file);
            }, 'image/jpeg', 0.65);
        };
        img.onerror = () => resolve(file);
        img.src = URL.createObjectURL(file);
    });
}

function EnregistrerModifProduit() {
    // Sync description (condition) from rich editor before submit
    const condEditor = document.getElementById('conditionEditor');
    const condHidden = document.getElementById('condition');
    if (condEditor && condHidden) condHidden.value = condEditor.innerHTML || '';

    var isAllValid = true;
    var categorie = $("#categorieChoix_next").val();
    var idProduit = $("#editId").val();
    var nomProduit = $("#productName").val();
    var poids = $("#productWeight").val().replace(/\s/g, '');
    var codeBar = $("#productBarcode").val();
    const condition = condEditor ? condEditor.innerHTML : $("#condition").val();
    var prix = $("#productPrice").val().replace(/\s/g, '');
    var reference = $("#reference").val();

    if (categorie == 0 || categorie == null) {
        isAllValid = false;
        $("#categorieChoix_next").siblings('span.erreur').html('catégorie obligatoire').css('display', 'block');
    }
    if (nomProduit.trim() == '') {
        isAllValid = false;
        $("#productName").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
    }
    if (prix.trim() == '' || parseInt(prix) == 0) {
        isAllValid = false;
        $("#productPrice").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
    }
    let statutImage1 = $('#imgRemoved1').val() === "0" ? false : true;
    let statutImage2 = $('#imgRemoved2').val() === "0" ? false : true;
    let statutImage3 = $('#imgRemoved3').val() === "0" ? false : true;
    let statutImage4 = $('#imgRemoved4').val() === "0" ? false : true;
    let removeAudio = $('#audioRemoved').val() === "0" ? false : true;
    let removeVideo = $('#videoRemoved').val() === "0" ? false : true;
    //alert('video :' + removeVideo + '\nimage 1' + statutImage1);
    //return;
    // Utiliser processedAudioBlob (audio découpé à 30s) au lieu du fichier original
    const audioToSend = processedAudioBlob; // Variable globale créée lors du découpage
    const videoToSend = processedVideoBlob; // Variable globale créée lors du découpage

    if (isAllValid) {
        // Utiliser FormData au lieu de JSON
        const formData = new FormData();
        formData.append('id', idProduit);
        formData.append('categorie', categorie);
        formData.append('libelle', nomProduit);
        formData.append('poidsTotal', poids);
        formData.append('codeBar', codeBar);
        formData.append('condition', condition);
        formData.append('prixVente', prix);
        formData.append('reference', reference);
        formData.append('removeImage1', statutImage1);
        formData.append('removeImage2', statutImage2);
        formData.append('removeImage3', statutImage3);
        formData.append('removeImage4', statutImage4);

        /*if (audioFile) formData.append('audio', audioFile, audioFile.name);
        if (videoFile) formData.append('video', videoFile, videoFile.name);*/
        // MODIFICATION ICI : Envoyer les blobs découpés à 30s avec des noms de fichiers appropriés
        if (audioToSend) {
            // Créer un nom de fichier basé sur le fichier original ou un nom par défaut
            const originalAudioFile = document.getElementById('audioInput').files[0];
            const audioFileName = originalAudioFile
                ? originalAudioFile.name.replace(/\.[^/.]+$/, '') + '_30s.webm'
                : 'audio_30s.webm';
            formData.append('audio', audioToSend, audioFileName);
        }

        if (videoToSend) {
            const videoInputEl = document.getElementById('videoInput');
            const originalVideoFile = videoInputEl && videoInputEl.files && videoInputEl.files[0];
            const videoFileName = originalVideoFile
                ? (originalVideoFile.name.replace(/\.[^/.]+$/, '') || 'video') + '_30s.webm'
                : 'video.webm';
            formData.append('video', videoToSend, videoFileName);
        }
        formData.append('removeVideo', removeVideo);
        formData.append('removeAudio', removeAudio);
        document.getElementById('SaveProd').disabled = true;
        document.getElementById('CloseProd').disabled = true;

        (async function doSubmit() {
            // Dernière compression vidéo si > 800 Ko (éviter erreur 413)
            const MAX_VIDEO_KO = 800;
            if (videoToSend && videoToSend.size > MAX_VIDEO_KO * 1024) {
                try {
                    const videoInputEl = document.getElementById('videoInput');
                    const originalVideoFile = videoInputEl && videoInputEl.files && videoInputEl.files[0];
                    const videoFileName = originalVideoFile
                        ? (originalVideoFile.name.replace(/\.[^/.]+$/, '') || 'video') + '_30s.webm'
                        : 'video.webm';
                    videoToSend = await compressVideoUntilUnderMaxKo(videoToSend, MAX_VIDEO_KO, () => {});
                    formData.delete('video');
                    formData.append('video', videoToSend, videoFileName);
                } catch (e) { console.warn('Compression vidéo finale:', e); }
            }
            var imageFile1 = $("#productImage1").get(0)?.files[0];
            var imageFile2 = $("#productImage2").get(0)?.files[0];
            var imageFile3 = $("#productImage3").get(0)?.files[0];
            var imageFile4 = $("#productImage4").get(0)?.files[0];
            var i1 = imageFile1 ? await compressImageIfNeeded(imageFile1, 120) : null;
            var i2 = imageFile2 ? await compressImageIfNeeded(imageFile2, 120) : null;
            var i3 = imageFile3 ? await compressImageIfNeeded(imageFile3, 120) : null;
            var i4 = imageFile4 ? await compressImageIfNeeded(imageFile4, 120) : null;
            if (i1) formData.append('imageFile1', i1, i1.name || 'img1.jpg');
            if (i2) formData.append('imageFile2', i2, i2.name || 'img2.jpg');
            if (i3) formData.append('imageFile3', i3, i3.name || 'img3.jpg');
            if (i4) formData.append('imageFile4', i4, i4.name || 'img4.jpg');
            if (document.getElementById('defaultCheck1Shop').checked == true) {
                formData.append("etatVisuel", 1);
            } else {
                formData.append("etatVisuel", 0);
            }

            $.ajax({
            url: "/CRUD/Add_EditProd",
            type: "POST",
            data: formData,
            processData: false,  // Important pour FormData
            contentType: false,  // Important pour FormData
            success: function (data) {
                document.getElementById('SaveProd').disabled = false;
                document.getElementById('CloseProd').disabled = false;
                if (data.success == true) {
                    $('.alert_Param').removeClass("hide").addClass("show showAlert");
                    $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                    $("#categorieChoix_next").val(categorie).trigger('change')
                    GetProduit(categorie);
                    if (idProduit == "") {
                        resetProduit();
                    } else {
                        setTimeout(function () {
                            fermerEditIframe();
                        }, 2500)
                    }
                    setTimeout(function () {
                        $('.alert_Param').addClass("hide").removeClass("show");
                        $("#audioClear").click();
                        $("#videoClear").click();
                    }, 2500);
                } else {
                    alert(data.message || "Erreur lors de l'envoi des données.");
                }
            },
            error: function (xhr, status, err) {
                document.getElementById('SaveProd').disabled = false;
                document.getElementById('CloseProd').disabled = false;
                if (xhr && xhr.responseJSON && xhr.responseJSON.message) {
                    alert(xhr.responseJSON.message);
                } else if (xhr && xhr.responseText) {
                    try {
                        var j = JSON.parse(xhr.responseText);
                        if (j.message) { alert(j.message); return; }
                    } catch (_) {}
                    if ((xhr.status === 404 || xhr.status === 413) && xhr.responseText.indexOf("maxRequestLength") >= 0) {
                        alert("Fichier(s) trop volumineux. Réduisez la taille des images ou de la vidéo (max 50 Mo total).");
                        return;
                    }
                }
                if (xhr && xhr.status === 413) {
                    alert("Requête trop volumineuse (413). Vidéo et images sont compressées automatiquement. Si l'erreur persiste, contactez l'hébergeur pour augmenter la limite (client_max_body_size pour nginx).");
                    return;
                }
                if (xhr && xhr.status === 404) {
                    alert("Requête trop volumineuse. Réduisez la taille des fichiers (images/vidéo).");
                    return;
                }
                alert("Erreur lors de l'envoi des données. " + (xhr ? "Statut : " + xhr.status : ""));
                console.error(xhr, status, err);
            }
        });
        })();
    }
}

function confirmDeleteProd() {
    const id = $('#deleteProdId').val();

    document.getElementById('ouiSup').disabled = true;
    document.getElementById('nonSup').disabled = true;
    $.ajax({
        url: '/CRUD/DeleteProduit',
        method: 'POST',
        data: { idP: id },
        success: function (data) {
            document.getElementById('ouiSup').disabled = false;
            document.getElementById('nonSup').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                GetProduit(categorie);
                setTimeout(function () {
                    fermerSupIframe();
                    $('.alert_Param').addClass("hide").removeClass("show");
                }, 2500);
            } else {
                document.getElementById('bloquerSup').textContent = data.message;
                setTimeout(function () {
                    document.getElementById('bloquerSup').textContent = "";
                }, 2500)
            }
        },
        error: function () {
            alert("Erreur lors de la suppression");
        }
    });
}
function confirmDeleteDepense() {
    const id = $('#deleteDepId').val();

    document.getElementById('ouiSupDepense').disabled = true;
    document.getElementById('nonSupDepense').disabled = true;
    $.ajax({
        url: '/CRUD/DeleteDepense',
        method: 'POST',
        data: { idDepense: id },
        success: function (data) {
            document.getElementById('ouiSupDepense').disabled = false;
            document.getElementById('nonSupDepense').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                GetDepense();
                setTimeout(function () {
                    fermerSupDepenseIframe();
                    $('.alert_Param').addClass("hide").removeClass("show");
                }, 2500);
            }
        },
        error: function () {
            alert("Erreur lors de la suppression");
        }
    });
}
function confirmDeleteCat() {
    const id = $('#deleteCatId').val();

    document.getElementById('ouiSupCat').disabled = true;
    document.getElementById('nonSupCat').disabled = true;
    $.ajax({
        url: '/CRUD/DeleteCategorie',
        method: 'POST',
        data: { idCat: id },
        success: function (data) {
            document.getElementById('ouiSupCat').disabled = false;
            document.getElementById('nonSupCat').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                GetCategorie();
                setTimeout(function () {
                    fermerSupCatIframe();
                    $('.alert_Param').addClass("hide").removeClass("show");
                }, 2500);
            } else {
                document.getElementById('bloquerSupCat').textContent = data.message;
                setTimeout(function () {
                    document.getElementById('bloquerSupCat').textContent = "";
                }, 2500)
            }
        },
        error: function () {
            alert("Erreur lors de la suppression");
        }
    });
}
function confirmDeleteCatProd() {
    const id = $('#deleteCatIdProd').val();

    document.getElementById('confirmDeleteCatProd').disabled = true;
    document.getElementById('fermerSupCatIframeProd').disabled = true;
    $.ajax({
        url: '/CRUD/DeleteCategorieProd',
        method: 'POST',
        data: { idCat: id },
        success: function (data) {
            document.getElementById('confirmDeleteCatProd').disabled = false;
            document.getElementById('fermerSupCatIframeProd').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                GetCategorieProduit();
                setTimeout(function () {
                    fermerSupCatIframeProd();
                    $('.alert_Param').addClass("hide").removeClass("show");
                }, 2500);
            } else {
                document.getElementById('bloquerSupCatProd').textContent = data.message;
                setTimeout(function () {
                    document.getElementById('bloquerSupCatProd').textContent = "";
                }, 2500)
            }
        },
        error: function () {
            alert("Erreur lors de la suppression");
        }
    });
}
function EnregistrerModifFourn() {
    var isAllValid = true;
    var idC = $("#editIdFourn").val();
    var nomClient = $("#nomCompletF").val();
    var adresse = $("#adresseF").val();
    var phone = (typeof getFullPhone === 'function') ? getFullPhone('phoneFCountryCode', 'phoneF') : $("#phoneF").val();

    // Réinitialiser les messages d'erreur
    $(".erreur").html('').css('display', 'none');

    // Validation du nom
    if (nomClient.trim() === '') {
        isAllValid = false;
        $("#nomCompletF").siblings('span.erreur').html('Champ obligatoire').css('display', 'block');
    }

    if (isAllValid) {
        const objData = {
            id: idC,
            libelle: nomClient,
            Adresse: adresse,
            Phone: phone,
        }

        document.getElementById('SaveF').disabled = true;
        document.getElementById('CloseF').disabled = true;

        $.ajax({
            url: "/CRUD/Add_EditFournisseur",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(objData),
            success: function (data) {
                if (data.success == true) {
                    $('.alert_Param').removeClass("hide").addClass("show showAlert");
                    $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                    GetFournisseur();

                    if (idC === "") {
                        resetFournisseur();
                    } else {
                        setTimeout(function () {
                            fermerEditIframeFourn();
                        }, 2500);
                    }

                    setTimeout(function () {
                        document.getElementById('SaveF').disabled = false;
                        document.getElementById('CloseF').disabled = false;
                        $('.alert_Param').addClass("hide").removeClass("show");
                    }, 2500);
                }
            },
            error: function (error) {
                alert("Erreur lors de l'envoi des données.");
                console.error(error);
            }
        });
    }
}
function EnregistrerModifClient() {
    var isAllValid = true;
    var idC = $("#editIdCl").val();
    var nomClient = $("#nomComplet").val();
    var adresse = $("#adresse").val();
    var email = $("#email").val();
    var phone = (typeof getFullPhone === 'function') ? getFullPhone('phoneCountryCode', 'phone') : $("#phone").val();
    var observation = $("#observation").val();

    // Réinitialiser les messages d'erreur
    $(".erreur").html('').css('display', 'none');

    // Validation du nom
    if (nomClient.trim() === '') {
        isAllValid = false;
        $("#nomComplet").siblings('span.erreur').html('Champ obligatoire').css('display', 'block');
    }

    // Validation de l'email
    if (email.trim() !== '') {
        var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            isAllValid = false;
            $("#email").siblings('span.erreur').html("Email invalide").css('display', 'block');
        }
    }

    if (isAllValid) {
        const objData = {
            id: idC,
            libelle: nomClient,
            Adresse: adresse,
            email: email,
            Phone: phone,
            Denomination: observation
        }

        document.getElementById('SaveClient').disabled = true;
        document.getElementById('CloseClient').disabled = true;

        $.ajax({
            url: "/CRUD/Add_EditClient",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(objData),
            success: function (data) {
                if (data.success == true) {
                    $('.alert_Param').removeClass("hide").addClass("show showAlert");
                    $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                    GetClient();

                    if (idC === "") {
                        resetClient();
                    } else {
                        setTimeout(function () {
                            fermerEditIframeClient();
                        }, 2500);
                    }

                    setTimeout(function () {
                        document.getElementById('SaveClient').disabled = false;
                        document.getElementById('CloseClient').disabled = false;
                        $('.alert_Param').addClass("hide").removeClass("show");
                    }, 2500);
                }
            },
            error: function (error) {
                alert("Erreur lors de l'envoi des données.");
                console.error(error);
            }
        });
    }
}
function confirmDeleteCl() {
    const id = $('#deleteClId').val();

    document.getElementById('ouiSupCl').disabled = true;
    document.getElementById('nonSupCl').disabled = true;
    $.ajax({
        url: '/CRUD/SupClient',
        method: 'POST',
        data: { idC: id },
        success: function (data) {
            document.getElementById('ouiSupCl').disabled = false;
            document.getElementById('nonSupCl').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                GetClient();
                setTimeout(function () {
                    fermerSupIframeCl();
                    $('.alert_Param').addClass("hide").removeClass("show");
                }, 2500);
            } else {
                document.getElementById('bloquerSupCl').textContent = data.message;
                setTimeout(function () {
                    document.getElementById('bloquerSupCl').textContent = "";
                }, 2500)
            }
        },
        error: function () {
            alert("Erreur lors de la suppression");
        }
    });
}
function confirmDeleteFourn() {
    const id = $('#deleteFournId').val();

    document.getElementById('ouiSupFourn').disabled = true;
    document.getElementById('nonSupFourn').disabled = true;
    $.ajax({
        url: '/CRUD/SupFournisseur',
        method: 'POST',
        data: { idC: id },
        success: function (data) {
            document.getElementById('ouiSupFourn').disabled = false;
            document.getElementById('nonSupFourn').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                GetFournisseur();
                setTimeout(function () {
                    fermerSupIframeFournisseur();
                    $('.alert_Param').addClass("hide").removeClass("show");
                }, 2500);
            } else {
                document.getElementById('bloquerSupFourn').textContent = data.message;
                setTimeout(function () {
                    document.getElementById('bloquerSupFourn').textContent = "";
                }, 2500)
            }
        },
        error: function () {
            alert("Erreur lors de la suppression");
        }
    });
}
function chargerInventaire() {
    const usePrixAchat = $('#chkPrixAchat').is(':checked');
    const usePrixVente = $('#chkPrixVente').is(':checked');

    $.ajax({
        url: '/CRUD/GetInventaireProduits',
        type: 'GET',
        data: {
            usePrixAchat: usePrixAchat,
            usePrixVente: usePrixVente
        },
        success: function (res) {
            if (res.success) {
                afficherInventaire(res);
            } else {
                alert("Erreur: " + res.message);
            }
        }
    });
}

function afficherInventaire(data) {
    const $tbody = $('#inventaireTable tbody');
    $tbody.empty();

    if (!data || !data.liste || data.liste.length === 0) {
        $tbody.append('<tr><td colspan="7">Aucune donnée disponible.</td></tr>');
        return;
    }

    data.liste.forEach(row => {
        $tbody.append(`
            <tr>
                <td>${row.reference}</td>
                <td>${row.NomProduit}</td>
                <td style="text-align:right">${separateur_mil(row.PrixAchat)}</td>
                <td style="text-align:right">${separateur_mil(row.PrixVente)}</td>
                <td style="text-align:right">${separateur_mil(row.Stock)}</td>
                <td style="text-align:right">${separateur_mil(row.RevenuTotal)}</td>
                <td style="text-align:right">${separateur_mil(row.Cumul)}</td>
            </tr>
        `);
    });

    $('#totalCell').text(separateur_mil(data.total));
}

function GetClient() {
    var check = '';
    var checkSup = '';
    if (droitEdit == "0") {
        check = 'disabled';
    }
    if (droitSupp == "0") {
        checkSup = 'disabled';
    }
    $.ajax({
        url: '/CRUD/GetClient',
        method: 'GET',
        dataType: 'json',
        success: function (data) {

            // 2. Préparer les lignes du tableau
            if (Array.isArray(data)) {
                const rows = data.map(item => `
                    <tr>
                        <td hidden>${item.id}</td>
                        <td>${item.nom}</td>
                        <td>${item.telephone}</td>
                        <td>${item.adresse}</td>
                        <td>${item.date_c}</td>
                        <td hidden>${item.observation}</td>
                        <td>${item.email}</td>
                        <td style='text-align:center;width:6%'>
                            <button class='buttonAct edit' onclick="openHistorieIframeClient(this)" id="HistorieClient" title="Historie ${item.nom}" style="color:#fff">Historie</button>
                            <button ${check} class='buttonAct edit' onclick="openEditIframeClient(this)" id="EditProdClient" title="Modifier"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>
                            <button ${checkSup} class='buttonAct sup' onclick="SupIframeClient(this)" id="SupProdClient" title="supprimer"><i class="fa-solid fa-trash" style="color:#fff"></i></button>
                        </td>
                    </tr>
                `);

                // 3. Remplir le tableau
                populateTable('#clientsTable', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des clients :', error);
        }
    });
}

function GetFournisseur() {
    var check = '';
    var checkSup = '';
    if (droitEdit == "0") {
        check = 'disabled';
    }
    if (droitSupp == "0") {
        checkSup = 'disabled';
    }
    $.ajax({
        url: '/CRUD/GetFournisseur',
        method: 'GET',
        dataType: 'json',
        success: function (data) {

            // 2. Préparer les lignes du tableau
            if (Array.isArray(data)) {
                const rows = data.map(item => `
                    <tr>
                        <td hidden>${item.id}</td>
                        <td>${item.nom}</td>
                        <td>${item.telephone}</td>
                        <td>${item.adresse}</td>
                        <td>${item.date_c}</td>
                        <td hidden>${item.observation}</td>
                        <td style='text-align:center;width:6%'>
                            <button hidden class='buttonAct edit' onclick="openHistorieIframeFourn(this)" id="HistorieFourn" title="Historie ${item.nom}" style="color:#fff">Historie</button>
                            <button ${check} class='buttonAct edit' onclick="openEditIframeFourn(this)" id="EditProdFourn" title="Modifier"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>
                            <button ${checkSup} class='buttonAct sup' onclick="SupIframeFourn(this)" id="SupProdFourn" title="supprimer"><i class="fa-solid fa-trash" style="color:#fff"></i></button>
                        </td>
                    </tr>
                `);

                // 3. Remplir le tableau
                populateTable('#FournisseursTable', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des clients :', error);
        }
    });
}
function filterTabH() {
    var isAllValid = true;
    var dateDebut = $("#DatedebutH").val();
    var dateFin = $("#DateFinH").val();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateDebut)) {
        isAllValid = false;
        $("#DatedebutH").siblings('span.erreur').html('Invalide.').css('display', 'block');
    } else {
        const [yearStr, monthStr, dayStr] = dateDebut.split("-");
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const day = parseInt(dayStr, 10);

        if (month < 1 || month > 12) {
            isAllValid = false;
            $("#DatedebutH").siblings('span.erreur').html('Mois invalide (valeur entre 1 et 12 attendue).').css('display', 'block');
        } else if (day < 1 || day > 31) {
            isAllValid = false;
            $("#DatedebutH").siblings('span.erreur').html('Jour invalide (valeur entre 1 et 31 attendue).').css('display', 'block');
        } else {
            const date = new Date(year, month - 1, day);
            if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
                if (month === 2 && day === 29) {
                    isAllValid = false;
                    $("#DatedebutH").siblings('span.erreur').html(`L'année ${year} n'est pas bissextile.`).css('display', 'block');
                } else {
                    isAllValid = false;
                    $("#DatedebutH").siblings('span.erreur').html(`${monthStr}/${year} ne dispose pas de ${day} jours.`).css('display', 'block');
                }
            }
        }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFin)) {
        isAllValid = false;
        $("#DateFinH").siblings('span.erreur').html('Invalide').css('display', 'block');
        //$("#fin").siblings('span.erreur').html('Format attendu : yyyy-MM-dd.').css('display', 'block');
    } else {
        const [yearStr, monthStr, dayStr] = dateFin.split("-");
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const day = parseInt(dayStr, 10);

        if (month < 1 || month > 12) {
            isAllValid = false;
            $("#DateFinH").siblings('span.erreur').html('Mois invalide (valeur entre 1 et 12 attendue).').css('display', 'block');
        } else if (day < 1 || day > 31) {
            isAllValid = false;
            $("#DateFinH").siblings('span.erreur').html('Jour invalide (valeur entre 1 et 31 attendue).').css('display', 'block');
        } else {
            const date = new Date(year, month - 1, day);
            if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
                if (month === 2 && day === 29) {
                    isAllValid = false;
                    $("#DateFinH").siblings('span.erreur').html(`L'année ${year} n'est pas bissextile.`).css('display', 'block');
                } else {
                    isAllValid = false;
                    $("#DateFinH").siblings('span.erreur').html(`${monthStr}/${year} ne dispose pas de ${day} jours.`).css('display', 'block');
                }
            }
        }
    }

    if ((/^\d{4}-\d{2}-\d{2}$/.test(dateDebut)) && (/^\d{4}-\d{2}-\d{2}$/.test(dateFin))) {

        const startDate = document.getElementById('DatedebutH').value;
        const endDate = document.getElementById('DateFinH').value;
        const resultElement = document.getElementById('messageStructH');
        const start = new Date(startDate);
        const end = new Date(endDate);

        const yearCloture = endDate.split('-')[0];
        // Vérifier si l'année a 4 caractères
        if (yearCloture.length === 4 && !isNaN(yearCloture)) {
            resultElement.textContent = '';
            if (end < start) {
                isAllValid = false;
                resultElement.textContent = 'La date fin doit être supérieure ou égale à la date début.';
            }
        }

    }
    if (isAllValid) {
        GetDataVente();
    }
}
function CloseModalClientDetail() {
    $('#overlayCat').hide();
}
function voirClient(idClient) {
    $.get("/CRUD/GetClientDetails", { id: idClient }, function (res) {
        if (res.success) {
            const client = res.infoClient[0];
            const activite = res.activiteCible[0];
            const ventes = res.ventesClient;

            let html = `
             <div class="row">
                <div class="col-md-12">
                    <div class="float-left" style='border:1px solid #9f9b9b;border-radius:3px'>
                        <h5 class="text-primary">🧍 Customer information</h5>
                        <ul class="listInfos">
                            <li><strong>Name :</strong> ${client.NomClient}</li>
                            <li><strong>Phone :</strong> ${client.TelClient}</li>
                            <li><strong>Address :</strong> ${client.AdresseClient}</li>
                        </ul>
                    </div>
                    <div class="float-right" style='border:1px solid #9f9b9b;border-radius:3px'>
                        <h5 class="text-primary">🏢 Related activity</h5>
                        <ul class="listInfos">
                            <li><strong>Denomination :</strong> ${activite.Denomination}</li>
                            <li><strong>Phone :</strong> ${activite.Phone}</li>
                            <li><strong>Address :</strong> ${activite.Adresse}</li>
                        </ul>
                    </div>
                </div>
            </div>

              <h6 class="text-primary">🧾 Sales history</h6>
              <div class="row">
                <div class="col-md-12" style="max-height: 200px; overflow-y: auto">
                  <table class="tabData" style="width:100%">
                    <thead class="sticky-top bg-white">
                      <tr>
                        <th>Date</th>
                        <th>Order</th>
                        <th>Total</th>
                        <th>Poured</th>
                        <th>Remaining</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>`;

            ventes.forEach(v => {
                html += `
                          <tr>
                            <td>${v.dateClVente}</td>
                            <td>${v.OrderNumber}</td>
                            <td style="text-align:right">${parseInt(v.FinalTotal).toLocaleString('fr-FR')}</td>
                            <td style="text-align:right">${parseInt(v.Montant_verse).toLocaleString('fr-FR')}</td>
                            <td style="text-align:right">${parseInt(v.Montant_Restant).toLocaleString('fr-FR')}</td>
                            <td style="text-align:center;width:4%">
                                <button class='btn btn-info btn-sm' onclick='voirDetailFactClient(${v.OrderId})'>
                                    <i class='fas fa-info'></i>
                                </button>
                            </td>
                          </tr>`;
            });

            html += `
                        </tbody>
                      </table>
                    </div>
                </div>
            `;

            $("#clientDetailsContent").html(html);
            $('#overlayCat').show();
            $('#modalClientDetails').modal('show');
        } else {
            alert("Erreur : " + res.message);
        }
    });
}
function voirDetailFactClient(orderId) {
    $.get("/CRUD/DetailFactureClient", { id: orderId }, function (res) {
        if (res.success) {
            let info = res.infoVente;
            let details = res.details;

            let html = `
                <div class="mb-2">
                     <div class="row">
                        <div class="col-md-12">
                            <div class="float-left">
                                <div class="fw-bold fs-6">Invoice Number</div>
                                <div class="text-primary fw-bold fs-5">${info.OrderNumber}</div>
                            </div>
                            <div class="float-right">
                                <div class="fw-bold fs-6">Invoice of</div>
                                <div class="text-primary fw-bold fs-5">${info.OrderDate}</div>
                            </div>
                        </div>
                    </div>
                </div>
                <hr />
                <div class="text-center fw-bold fs-5">Seller Name</div>
                <div class="text-center text-info fs-4 mb-3"><em>${info.nom_completU}</em></div>
                <div class="row">
                    <div class="col-md-12" style="max-height: 200px; overflow-y: auto">
                        <table class="tabData" style="width:100%">
                            <thead class="sticky-top bg-white">
                                <tr>
                                    <th>Product</th>
                                    <th>Selling price</th>
                                    <th>Quantity</th>
                                    <th>Amount</th>
                                </tr>
                            </thead>
                            <tbody>
                    `;
            let total = 0;
            details.forEach(item => {
                html += `
                    <tr>
                        <td>${item.NomMarch}</td>
                        <td style="text-align:right">${parseInt(item.UnitPrice).toLocaleString('en-US')}</td>
                        <td  style="text-align:right">${parseInt(item.Quantity).toLocaleString('en-US')}</td>
                        <td style="text-align:right">${parseInt(item.Total).toLocaleString('en-US')}</td>
                    </tr>
                `;
                total += item.Total;
            });
            html += `</tbody>
                        <tfoot>
                            <tr class="table-secondary fw-bold">
                                <td colspan="3" class="text-center">Total</td>
                                <td class="text-end">${parseInt(total).toLocaleString('en-US')}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
             </div>`;

            $("#factureDetailsContent").html(html);
            $('#modalDetailFacture').modal('show');
        } else {
            alert(res.message || "Erreur lors du chargement des détails.");
        }
    });
}
function chargerTableRapportClient() {
    $.get("/CRUD/RapportClient", {}, function (res) {
        if (res.success) {
            const rows = res.data.map(row => {
                const format = val => Number(val).toLocaleString('fr-FR');
                return `
                    <tr>
                        <td style="text-align:center">${row.NomClient}</td>
                        <td style="text-align:right;">${parseInt(row.MontantTotal).toLocaleString('fr-FR')}</td>
                        <td style="text-align:right;">${parseInt(row.MontantVerse).toLocaleString('fr-FR')}</td>
                        <td style="text-align:right;">${parseInt(row.MontantRestant).toLocaleString('fr-FR')}</td>
                        <td style="text-align:center;width:4%">
                            <button class='btn btn-info btn-sm' onclick='voirClient(${row.IdClient})'>
                                <i class='fas fa-info'></i>
                            </button>
                        </td>
                    </tr>`;
            });

            populateTable('#tabRapportClient', null, rows);

            // Mettre à jour le tfoot manuellement
            const format = val => Number(val).toLocaleString('fr-FR');
            //$('#tabRapportClient tfoot th').eq(1).html(`<strong>${format(res.total.MontantTotal)}</strong>`);
            $('#tabRapportClient tfoot th').eq(1).html(`<strong>${parseInt(res.total.MontantTotal).toLocaleString('fr-FR')}</strong>`);
            $('#tabRapportClient tfoot th').eq(2).html(`<strong>${parseInt(res.total.MontantVerse).toLocaleString('fr-FR')}</strong>`);
            $('#tabRapportClient tfoot th').eq(3).html(`<strong>${parseInt(res.total.MontantRestant).toLocaleString('fr-FR')}</strong>`);
        }
    });
}

function chargerTableRapportFournisseur() {
    $.get("/CRUD/RapportFournisseur", {}, function (res) {
        if (res.success) {
            const rows = res.data.map(row => {
                return `
                    <tr>
                        <td style="text-align:center">${row.NomFourn || row.NomFournisseur || ''}</td>
                        <td style="text-align:right;">${parseInt(row.MontantTotal).toLocaleString('fr-FR')}</td>
                        <td style="text-align:right;">${parseInt(row.MontantVerse).toLocaleString('fr-FR')}</td>
                        <td style="text-align:right;">${parseInt(row.MontantRestant).toLocaleString('fr-FR')}</td>
                        <td style="text-align:center;width:4%"></td>
                    </tr>`;
            });
            populateTable('#tabRapportFournisseur', null, rows);
            $('#tabRapportFournisseur tfoot th').eq(1).html(`<strong>${parseInt(res.total.MontantTotal).toLocaleString('fr-FR')}</strong>`);
            $('#tabRapportFournisseur tfoot th').eq(2).html(`<strong>${parseInt(res.total.MontantVerse).toLocaleString('fr-FR')}</strong>`);
            $('#tabRapportFournisseur tfoot th').eq(3).html(`<strong>${parseInt(res.total.MontantRestant).toLocaleString('fr-FR')}</strong>`);
        }
    });
}

function GetDataVente() {
    var idC = $("#HistorieID").val();
    var date1 = $("#DatedebutH").val();
    var date2 = $("#DateFinH").val();
    $.ajax({
        url: '/CRUD/GetVenteClientCible',
        method: 'GET',
        dataType: 'json',
        data: {
            idC: idC,
            debut: date1,
            fin: date2
        },
        success: function (data) {
            let total = 0, totalRestant = 0, totalVerse = 0, totalPaye = 0;
            if (Array.isArray(data)) {
                const rowsImpaye = data
                    .filter(item => parseFloat(item.Montant_Restant) > 0)
                    .map(item => {
                        const montantVerse = parseFloat(item.Montant_verse);
                        const finalTotal = parseFloat(item.FinalTotal);

                        total += parseInt(item.FinalTotal);
                        totalRestant += parseInt(item.Montant_Restant);
                        totalVerse += parseInt(item.Montant_verse);
                        let etat = '';
                        let couleur = '';
                        if (montantVerse === 0) {
                            etat = 'IMPAYÉ';
                            couleur = 'red';
                        } else if (montantVerse < finalTotal) {
                            etat = 'PARTIEL';
                            couleur = 'orange';
                        } else if (montantVerse === finalTotal) {
                            etat = 'PAYÉ';
                            couleur = 'green';
                        }
                        return `
                            <tr>
                                <td hidden>${item.OrderId}</td>
                                <td>${item.OrderNumber}</td>
                                <td style="text-align:right">${separateur_mil(parseInt(item.FinalTotal))}</td>
                                <td style="text-align:right">${separateur_mil(parseInt(item.Montant_Restant))}</td>
                                <td style="text-align:right">${separateur_mil(parseInt(item.Montant_verse))}</td>
                                <td style="text-align:center">${item.OrderDateDetail}</td>
                                <td><span style="color:${couleur};font-weight:600">${etat}</span></td>
                            </tr>
                        `;
                    });

                const rowsPaye = data
                    .filter(item => parseFloat(item.Montant_Restant) === 0)
                    .map(item => {
                        totalPaye += parseInt(item.FinalTotal);
                        return `
                                    <tr>
                                        <td hidden>${item.OrderId}</td>
                                        <td>${item.OrderNumber}</td>
                                        <td style="text-align:right">${separateur_mil(parseInt(item.FinalTotal))}</td>
                                        <td style="text-align:center">${item.OrderDateDetail}</td>
                                    </tr>
                                `;
                    });

                populateTable('#tabImpaye', null, rowsImpaye);
                populateTable('#tabPaye', null, rowsPaye);

                $('#totalMontantTotal').text(total.toLocaleString());
                $('#totalMontantRestant').text(totalRestant.toLocaleString());
                $('#totalMontantVerse').text(totalVerse.toLocaleString());

                $('#totalMontantPaye').text(totalPaye.toLocaleString());
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des ventes :', error);
        }
    });
}
function GetDepense() {
    var date1 = $("#Datedebut").val();
    var date2 = $("#DateFin").val();
    var categorie = $("#categorie").val();
    var check = '';
    var checkSup = '';

    if (droitEdit == "0") check = 'disabled';
    if (droitSupp == "0") checkSup = 'disabled';

    $.ajax({
        url: '/CRUD/GetDepense',
        method: 'GET',
        dataType: 'json',
        data: {
            categorie: categorie,
            debut: date1,
            fin: date2
        },
        success: function (data) {
            let total = 0;
            const rows = [];

            if (Array.isArray(data)) {
                data.forEach(item => {
                    total += parseFloat(item.montant); // ← cumul ici

                    rows.push(`
                        <tr>
                            <td hidden>${item.id}</td>
                            <td>${item.nom}</td>
                            <td>${item.nature}</td>
                            <td style="text-align:right">${separateur_mil(item.montant)}</td>
                            <td>${item.date_c}</td>
                            <td>${item.nom_completU}</td>
                            <td hidden>${item.categorie}</td>
                            <td style='text-align:center;width:6%'>
                                <button ${check} class='buttonAct edit' onclick="openEditIframeDepense(this)" id="EditProdDepense" title="Modifier">
                                    <i class="fa-solid fa-pencil" style="color:#fff"></i>
                                </button>
                                <button ${checkSup} class='buttonAct sup' onclick="SupIframeDepense(this)" id="SupProdDepense" title="supprimer">
                                    <i class="fa-solid fa-trash" style="color:#fff"></i>
                                </button>
                            </td>
                        </tr>
                    `);
                });
                $('#totalDepense').text(separateur_mil(total));
                // Ajouter ligne de total si besoin (optionnel)

                //rows.push(`
                //    <tr style="font-weight:bold;background-color:#f0f0f0">
                //        <td colspan="3" style="text-align:right">TOTAL</td>
                //        <td style="text-align:right">${separateur_mil(total)}</td>
                //        <td colspan="4"></td>
                //    </tr>
                //`);

                // Remplir le tableau
                populateTable('#depenseTable', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des clients :', error);
        }
    });
}

function chargerClassement() {
    var isAllValid = true;
    const dateDebut = $('#dateDebutP').val();
    const dateFin = $('#dateFinP').val();
    const byQuantite = $('#byQuantite').is(':checked');
    const byMarge = $('#byMarge').is(':checked');
    const byMontant = $('#byMontant').is(':checked');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateDebut)) {
        isAllValid = false;
        $("#dateDebutP").siblings('span.erreur').html('Invalide.').css('display', 'block');
    } else {
        const [yearStr, monthStr, dayStr] = dateDebut.split("-");
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const day = parseInt(dayStr, 10);

        if (month < 1 || month > 12) {
            isAllValid = false;
            $("#dateDebutP").siblings('span.erreur').html('Mois invalide (valeur entre 1 et 12 attendue).').css('display', 'block');
        } else if (day < 1 || day > 31) {
            isAllValid = false;
            $("#dateDebutP").siblings('span.erreur').html('Jour invalide (valeur entre 1 et 31 attendue).').css('display', 'block');
        } else {
            const date = new Date(year, month - 1, day);
            if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
                if (month === 2 && day === 29) {
                    isAllValid = false;
                    $("#dateDebutP").siblings('span.erreur').html(`L'année ${year} n'est pas bissextile.`).css('display', 'block');
                } else {
                    isAllValid = false;
                    $("#dateDebutP").siblings('span.erreur').html(`${monthStr}/${year} ne dispose pas de ${day} jours.`).css('display', 'block');
                }
            }
        }
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFin)) {
        isAllValid = false;
        $("#dateFinP").siblings('span.erreur').html('Invalide').css('display', 'block');
        //$("#fin").siblings('span.erreur').html('Format attendu : yyyy-MM-dd.').css('display', 'block');
    } else {
        const [yearStr, monthStr, dayStr] = dateFin.split("-");
        const year = parseInt(yearStr, 10);
        const month = parseInt(monthStr, 10);
        const day = parseInt(dayStr, 10);

        if (month < 1 || month > 12) {
            isAllValid = false;
            $("#dateFinP").siblings('span.erreur').html('Mois invalide (valeur entre 1 et 12 attendue).').css('display', 'block');
        } else if (day < 1 || day > 31) {
            isAllValid = false;
            $("#dateFinP").siblings('span.erreur').html('Jour invalide (valeur entre 1 et 31 attendue).').css('display', 'block');
        } else {
            const date = new Date(year, month - 1, day);
            if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
                if (month === 2 && day === 29) {
                    isAllValid = false;
                    $("#dateFinP").siblings('span.erreur').html(`L'année ${year} n'est pas bissextile.`).css('display', 'block');
                } else {
                    isAllValid = false;
                    $("#dateFinP").siblings('span.erreur').html(`${monthStr}/${year} ne dispose pas de ${day} jours.`).css('display', 'block');
                }
            }
        }
    }

    if ((/^\d{4}-\d{2}-\d{2}$/.test(dateDebut)) && (/^\d{4}-\d{2}-\d{2}$/.test(dateFin))) {

        const startDate = document.getElementById('dateDebutP').value;
        const endDate = document.getElementById('dateFinP').value;
        const resultElement = document.getElementById('messageStructClass');
        const start = new Date(startDate);
        const end = new Date(endDate);

        const yearCloture = endDate.split('-')[0];
        // Vérifier si l'année a 4 caractères
        if (yearCloture.length === 4 && !isNaN(yearCloture)) {
            resultElement.textContent = '';
            if (end < start) {
                isAllValid = false;
                resultElement.textContent = 'La date fin doit être supérieure ou égale à la date début.';
            }
        }
        setTimeout(function () {
            document.getElementById('messageStructClass').textContent = "";
        }, 2500)
    }
    if (isAllValid) {
        $.ajax({
            url: '/CRUD/ClassementProduits',
            method: 'GET',
            data: {
                dateDebut: dateDebut,
                dateFin: dateFin,
                byQuantite: byQuantite,
                byMarge: byMarge,
                byMontant: byMontant,
            },
            success: function (data) {
                let totalQ = 0, totalMnt = 0, totalMarge = 0;

                const rows = data.map(row => {
                    totalQ += row.QuantiteVendue;
                    totalMnt += row.MontantTotalVente;
                    totalMarge += row.MargeTotale;

                    return `
                    <tr>
                        <td style="text-align:right">${row.Position}</td>
                        <td hidden>${row.IdP}</td>
                        <td>${row.NomProduit}</td>
                        <td style="text-align:right">${row.QuantiteVendue.toLocaleString()}</td>
                        <td style="text-align:right">${row.MontantTotalVente.toLocaleString()}</td>
                        <td style="text-align:right">${row.MargeTotale.toLocaleString()}</td>
                    </tr>
                `;
                });

                populateTable('#classementTable', null, rows);

                $('#totalQuantite').text(totalQ.toLocaleString());
                $('#totalMontant').text(totalMnt.toLocaleString());
                $('#totalMarge').text(totalMarge.toLocaleString());
            },
            error: function (xhr, status, error) {
                alert("Erreur lors du chargement des données.");
                console.error(error);
            }
        });
    }
}
function isValidDateTimeLocal(value, $input, label) {
    const erreurSpan = $input.siblings('span.erreur');
    erreurSpan.html('').hide();

    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
        erreurSpan.html(`${label} invalide. Format attendu : yyyy-MM-ddThh:mm`).show();
        return false;
    }

    const [datePart, timePart] = value.split('T');
    const [yearStr, monthStr, dayStr] = datePart.split("-");
    const [hourStr, minuteStr] = timePart.split(":");

    const year = parseInt(yearStr);
    const month = parseInt(monthStr);
    const day = parseInt(dayStr);
    const hour = parseInt(hourStr);
    const minute = parseInt(minuteStr);

    // Contrôles de base
    if (isNaN(year) || isNaN(month) || isNaN(day) || isNaN(hour) || isNaN(minute)) {
        erreurSpan.html(`${label} invalide.`).show();
        return false;
    }

    // Contrôle de l'heure
    if (hour < 0 || hour > 23) {
        erreurSpan.html(`Heure invalide dans ${label} (valeur entre 00 et 23 attendue).`).show();
        return false;
    }
    if (minute < 0 || minute > 59) {
        erreurSpan.html(`Minute invalide dans ${label} (valeur entre 00 et 59 attendue).`).show();
        return false;
    }

    // Contrôle de la date
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
        if (month === 2 && day === 29) {
            erreurSpan.html(`L'année ${year} n'est pas bissextile.`).show();
        } else {
            erreurSpan.html(`${monthStr}/${year} ne dispose pas de ${day} jours.`).show();
        }
        return false;
    }

    return true;
}

function filterVenteReel() {
    const dateDebut = $('#debutVenteReel').val();
    const dateFin = $('#findVenteReel').val();
    let isAllValid = true;

    isAllValid &= isValidDateTimeLocal(dateDebut, $('#debutVenteReel'), 'Date de début');
    isAllValid &= isValidDateTimeLocal(dateFin, $('#findVenteReel'), 'Date de fin');

    if (isAllValid) {
        const start = new Date(dateDebut);
        const end = new Date(dateFin);

        if (end < start) {
            isAllValid = false;
            $('#messageStructVenteReel').text('La date fin doit être supérieure ou égale à la date début.');
            setTimeout(() => {
                $('#messageStructVenteReel').text('');
            }, 2500);
        }
    }

    if (isAllValid) {
        $.ajax({
            url: '/CRUD/VenteRegroupee',
            method: 'GET',
            data: {
                dateDebut: dateDebut,
                dateFin: dateFin,
            },
            success: function (data) {
                let totalMontant = 0, totalPaie = 0, totalRestant = 0;
                const rows = data.map(item => {
                    totalMontant += item.montantTotal;
                    totalPaie += item.paiement;
                    totalRestant += item.restant;
                    return `
                    <tr>
                        <td>${item.dateFact}</td>
                        <td>${item.facture}</td>
                        <td>${item.nomClient}</td>
                        <td style="text-align:right">${item.montantTotal.toLocaleString('fr-FR')}</td>
                        <td style="text-align:right">${item.paiement.toLocaleString('fr-FR')}</td>
                        <td style="text-align:right">${item.restant.toLocaleString('fr-FR')}</td>
                    </tr>`;
                });
                populateTable('#VenteReelTable', null, rows);
                $('#totalMontantVenteReel').text(totalMontant.toLocaleString());
                $('#totalMontantPaiementReel').text(totalPaie.toLocaleString());
                $('#totalMontantRestantReel').text(totalRestant.toLocaleString());
            },
            error: function (xhr, status, error) {
                alert("Erreur lors du chargement des données.");
                console.error(error);
            }
        });
    }

}
function filterVenteReelDetail() {
    const dateDebut = $('#debutDetailVenteReel').val();
    const dateFin = $('#findDetailVenteReel').val();
    let isAllValid = true;

    isAllValid &= isValidDateTimeLocal(dateDebut, $('#debutDetailVenteReel'), 'Date de début');
    isAllValid &= isValidDateTimeLocal(dateFin, $('#findDetailVenteReel'), 'Date de fin');

    if (isAllValid) {
        const start = new Date(dateDebut);
        const end = new Date(dateFin);

        if (end < start) {
            isAllValid = false;
            $('#messageStructDetailVenteReel').text('La date fin doit être supérieure ou égale à la date début.');
            setTimeout(() => {
                $('#messageStructDetailVenteReel').text('');
            }, 2500);
        }
    }

    if (isAllValid) {
        $.ajax({
            url: '/CRUD/VenteRegroupeDetail',
            method: 'GET',
            data: {
                dateDebut: dateDebut,
                dateFin: dateFin,
            },
            success: function (data) {
                let totalMontant = 0;
                const rows = data.listeDetail.map(item => {
                    totalMontant += item.montant;
                    return `
                    <tr>
                        <td>${item.reference}</td>
                        <td>${item.nomProduit}</td>
                        <td>${item.prixUnitaire}</td>
                        <td>${item.quantite}</td>
                        <td style="text-align:right">${item.montant.toLocaleString('fr-FR')}</td>
                    </tr>`;
                });
                populateTable('#VenteDetailReelTable', null, rows);
                $('#totalMontantDetailReel').text(totalMontant.toLocaleString());
            },
            error: function (xhr, status, error) {
                alert("Erreur lors du chargement des données.");
                console.error(error);
            }
        });
    }

}

function Importation() {
    var titre = "IMPORTATION PRODUIT";
    document.getElementById('titleProdImport').textContent = titre;
    $('#overlay').show();             // afficher l’overlay
    $('#ImportModal').addClass('show');
    resetExcelImportFields();
    //GetDataImprimer();
}
function CategorieProduct() {
    $("#overlay").show();
    $("#CategorieProductModal").addClass('show');
    if (typeof window.ReportUtils !== 'undefined' && window.ReportUtils.createReportActionBar) {
        var bar = document.getElementById('categoriesMarchandisesReportActionBar');
        if (bar) { bar.innerHTML = window.ReportUtils.createReportActionBar('categoriesMarchandisesReportPrintArea', 'Liste des catégories des marchandises', 'categories_marchandises'); bar.style.display = 'block'; }
    }
}
ImportationFeuille();
let workbookGlobal = null;
function ImportationFeuille() {
    document.querySelector('.choiceFeuilleImport').addEventListener('click', function () {
        document.getElementById('excelFileInput').click();
    });

    document.getElementById('excelFileInput').addEventListener('change', function (e) {
        const file = e.target.files[0];
        const errorSpan = document.getElementById("errorChoiceFeuille");
        const fileNameInput = document.getElementById("nomFichierExcel");
        const sheetSelect = document.querySelector('.listFeuilleImport');

        // Réinitialisation
        errorSpan.textContent = "";
        sheetSelect.innerHTML = "";
        fileNameInput.value = "";
        workbookGlobal = null;

        if (!file) return;

        const allowedExtensions = ['xlsx', 'xls'];
        const fileExtension = file.name.split('.').pop().toLowerCase();
        if (!allowedExtensions.includes(fileExtension)) {
            errorSpan.textContent = "⛔ Seuls les fichiers .xlsx ou .xls sont autorisés.";
            e.target.value = "";
            return;
        }

        if (file.size === 0) {
            errorSpan.textContent = "⛔ Le fichier est vide.";
            e.target.value = "";
            return;
        }

        const reader = new FileReader();
        reader.onload = function (evt) {
            try {
                const data = evt.target.result;
                const workbook = XLSX.read(data, { type: 'binary' });

                if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
                    errorSpan.textContent = "⛔ Aucune feuille détectée dans le fichier.";
                    e.target.value = "";
                    return;
                }

                workbookGlobal = workbook;

                workbook.SheetNames.forEach(sheet => {
                    const option = document.createElement('option');
                    option.textContent = sheet;
                    option.value = sheet;
                    sheetSelect.appendChild(option);
                });

                fileNameInput.value = file.name;

                // Charger les colonnes de la première feuille
                const firstSheetName = workbook.SheetNames[0];
                sheetSelect.value = firstSheetName;
                chargerColonnesFeuille(firstSheetName);
            } catch (err) {
                alert('mario')
                errorSpan.textContent = "⛔ Erreur lors de la lecture du fichier.";
                e.target.value = "";
            }
        };
        reader.readAsBinaryString(file);
    });

    document.querySelector('.ListerFeuilleImport').addEventListener('click', function () {
        const errorSpan = document.getElementById("errorChoiceFeuille");
        if (!workbookGlobal) {
            errorSpan.textContent = "Veuillez d'abord sélectionner un fichier Excel.";
        } else {
            errorSpan.textContent = "";
        }
    });

    document.querySelector(".listFeuilleImport").addEventListener("change", function () {
        const feuilleChoisie = this.value;
        if (feuilleChoisie && workbookGlobal) {
            chargerColonnesFeuille(feuilleChoisie);
        }
    });
    document.getElementById("btnExporterAnomalies").addEventListener("click", function () {
        const table = document.querySelector("#tabComptesImportesAnomalie");
        const ws = XLSX.utils.table_to_sheet(table);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "AnomaliesProduits");
        XLSX.writeFile(wb, "Anomalies_Produits.xlsx");
    });


    $("#btnFermerModalImport").click(function () {
        $('#ImportModal').removeClass('show');
        $('#overlay').hide();
    });
    $("#btnFermerModalCategorieProduct").click(function () {
        $('#CategorieProductModal').removeClass('show');
        $('#overlay').hide();
    });

    // Format numérique forcé
    ['colCode', 'colLibelle', 'colPrixAchat', 'colReference', 'colBarre', 'ligneDu', 'ligneAu']
        .forEach(id => formatChiffreInput(document.getElementById(id)));
}


function chargerColonnesFeuille(nomFeuille) {
    if (!workbookGlobal || !nomFeuille) return;

    const worksheet = workbookGlobal.Sheets[nomFeuille];
    if (!worksheet || !worksheet['!ref']) return;

    const range = XLSX.utils.decode_range(worksheet['!ref']);
    const colonneSelecteurs = document.querySelectorAll(".colonneFeuille");

    const columnNamesSet = new Set();
    const duplicates = [];

    // 🔁 Vider tous les selects de classe colonneFeuille
    colonneSelecteurs.forEach(sel => sel.innerHTML = "");

    // 🧠 Parcourir les colonnes de la première ligne (en-tête)
    for (let C = range.s.c; C <= range.e.c; ++C) {
        const cellAddress = { c: C, r: range.s.r };
        const cellRef = XLSX.utils.encode_cell(cellAddress);
        const cell = worksheet[cellRef];

        let columnName = (cell?.v || "").toString().trim().toUpperCase();
        if (!columnName) columnName = `COL ${C + 1}`;

        if (columnNamesSet.has(columnName)) {
            duplicates.push(columnName);
        } else {
            columnNamesSet.add(columnName);

            colonneSelecteurs.forEach(sel => {
                const opt = document.createElement("option");
                opt.value = C + 1; // 1-based index
                opt.text = columnName;
                sel.appendChild(opt);
            });
        }
    }

    // 🎯 Sélectionner la première option par défaut + reinit Select2
    $(".colonneFeuille").each(function () {
        const firstVal = $(this).find("option:first").val();
        $(this).val(firstVal).trigger("change");
    }).select2();

    // 🛠️ Définir certaines colonnes à "0" (non sélectionnée)
    ["colPrixAchat", "colReference", "colBarre"].forEach(id => {
        const sel = document.getElementById(id);
        if (sel) {
            sel.value = "0";
            $(sel).trigger("change");
        }
    });

    // ⚠️ Gestion des erreurs si colonnes en double
    const errorColonne = document.getElementById("errorColonne");
    const btnValider = document.getElementById("ValiderImportRub");

    if (duplicates.length > 0) {
        const fileInput = document.getElementById("excelFileInput");
        if (fileInput) {
            fileInput.value = "";
            if (fileInput.value) {
                const newInput = fileInput.cloneNode(true);
                fileInput.parentNode.replaceChild(newInput, fileInput);
            }
        }

        if (errorColonne)
            errorColonne.textContent = "⚠️ Colonnes en double détectées : " + duplicates.join(", ");
        if (btnValider)
            btnValider.disabled = true;
    } else {
        if (errorColonne) errorColonne.textContent = "";
        if (btnValider) btnValider.disabled = false;
    }
}




let anomaliesData = []; // Global pour l'export

function chargerComptesAvecAnomalies(jsonData, colCode, colLibelle, colPrixAchat, colReference, colBarre) {
    const tableBodyOk = document.querySelector("#tabComptesImportes tbody");
    const tableBodyAnomalies = document.querySelector("#tabComptesImportesAnomalie tbody");
    tableBodyOk.innerHTML = "";
    tableBodyAnomalies.innerHTML = "";

    const codesSet = new Set();
    const allCodesImportes = [];
    let anomalieTrouvee = false;

    for (let i = 0; i < jsonData.length; i++) {
        const row = jsonData[i];
        if (!row || row.length === 0) continue;

        const code = (row[colCode] || "").toString().trim().toUpperCase();
        const libelle = (row[colLibelle] || "").toString().trim();
        const prixAchat = (row[colPrixAchat] || "").toString().trim();
        const reference = (row[colReference] || "").toString().trim();
        const codeBarre = (row[colBarre] || "").toString().trim();

        const anomalies = [];

        if (code === "") anomalies.push("Le nom du produit n'est pas renseigné");

        // Prix de vente : requis et nombre
        if (libelle === "") {
            anomalies.push("Le Prix de vente du produit n'est pas renseigné");
        } else {
            const libelleClean = libelle.replace(",", ".");
            if (isNaN(libelleClean) || !/^\d+(\.\d{1,2})?$/.test(libelleClean)) {
                anomalies.push("Le Prix de vente doit être un nombre valide (ex: 100 ou 100.50)");
            }
        }
        // Prix d'achat : facultatif mais doit être nombre
        if (prixAchat !== "") {
            const prixAchatClean = prixAchat.replace(",", ".");
            if (isNaN(prixAchatClean) || !/^\d+(\.\d{1,2})?$/.test(prixAchatClean)) {
                anomalies.push("Le Prix d'achat doit être un nombre valide (ex: 50 ou 50.75)");
            }
        }



        const tr = document.createElement("tr");
        tr.innerHTML = `<td>${code}</td><td>${libelle}</td><td>${prixAchat}</td><td>${reference}</td><td>${codeBarre}</td>`;

        if (anomalies.length > 0) {
            anomalieTrouvee = true;
            tr.style.backgroundColor = getAnomalieCouleur(anomalies[0]);
            tr.title = anomalies.join(" | ");
            tableBodyAnomalies.appendChild(tr);
        } else {
            tableBodyOk.appendChild(tr);
        }

        if (code !== "") codesSet.add(code);
    }

    // ✅ Activer/Désactiver le bouton d'enregistrement
    //$("#SaveProduit").prop('disabled', anomalieTrouvee);

    // ✅ Affichage message
    const messageErreur = document.getElementById("messageErreurProduit");
    if (messageErreur) {
        messageErreur.textContent = anomalieTrouvee
            //? "❌ Impossible d’enregistrer : des anomalies sont présentes dans le tableau."
            ? "❌ Des anomalies ont été détectées seule les données normales vont être enregistré."
            : "";
    }

    // ✅ Affichage du bouton d'export anomalies
    $("#btnExporterAnomalies").toggle(anomalieTrouvee);
}
function envoyerProduitsParLots(listeProduits, tailleLot = 100) {
    let index = 0;

    function envoyerProchainLot() {
        const lot = listeProduits.slice(index, index + tailleLot);
        if (lot.length === 0) {
            hideLoader();
            afficherMessage("✅ Tous les produits ont été enregistrés.");
            GetProduit(categorie);
            resetExcelImportFields();
            fermerIframeImport();
            return;
        }

        $.ajax({
            url: '/CRUD/AddAllProduit',
            method: 'POST',
            data: JSON.stringify({ listOfAllProd: lot }),
            contentType: 'application/json; charset=utf-8',
            dataType: 'json',
            success: function () {
                index += tailleLot;
                envoyerProchainLot(); // Envoie le lot suivant
            },
            error: function (xhr, status, error) {
                console.error("Erreur AJAX :", error);
                hideLoader();
                afficherMessage("❌ Erreur d'envoi des produits.");
            }
        });
    }

    envoyerProchainLot(); // Démarre la boucle
}
function SaveProduit() {
    showLoader();
    const allProduits = [];
    $("#tabComptesImportes tbody tr").each(function () {
        const $row = $(this);
        allProduits.push({
            nomProduitP: $row.find("td:eq(0)").text().trim(),
            prixVenteP: $row.find("td:eq(1)").text().trim(),
            prixAchatP: $row.find("td:eq(2)").text().trim(),
            referenceP: $row.find("td:eq(3)").text().trim(),
            codeBarre: $row.find("td:eq(4)").text().trim(),
        });
    });

    document.getElementById('SaveProduit').disabled = true;
    envoyerProduitsParLots(allProduits); // ✅ nouvelle fonction
}


function afficherMessage(message) {
    $('.alert_Param').removeClass("hide").addClass("show showAlert");
    $(".result_Param").html(`<font style="color: #ce8500;">${message}</font>`);
    setTimeout(() => {
        $('.alert_Param').addClass("hide").removeClass("show");
    }, 1000);
}
function getAnomalieCouleur(erreur) {
    switch (erreur) {
        case "Compte non rattaché": return "#00e5ff";
        case "Compte existe déjà": return "#00bcd4";
        case "Format de compte non conforme à la structure": return "red";
        case "Le Prix de vente du produit n'est pas renseigné": return "#ff9800";
        case "Longueur de compte incorrecte": return "#03a9f4";
        case "Doublon sur le fichier": return "#e91e63";
        case "Le nom du produit n'est pas renseigné": return "#f44336";
        case "Le Prix de vente doit être un entier": return "#ffcc80"; // orange clair
        case "Le Prix d'achat doit être un entier": return "#ffe082"; // jaune clair
        default: return "#ffffff";
    }
}

function ImporterComptesPlan() {
    const fileInput = document.getElementById('excelFileInput');
    const feuille = document.querySelector('select.listFeuilleImport').value;
    const ligneDu = parseInt(document.getElementById('ligneDu').value) || 1;
    const ligneAu = parseInt(document.getElementById('ligneAu').value) || ligneDu;

    const colCode = parseInt(document.getElementById('colCode').value) - 1;
    const colLibelle = parseInt(document.getElementById('colLibelle').value) - 1;
    const colAchat = parseInt(document.getElementById('colPrixAchat').value) - 1;
    const colReference = parseInt(document.getElementById('colReference').value) - 1;
    const colBarre = parseInt(document.getElementById('colBarre').value) - 1;

    // 🧠 Colonnes définies
    const colonnes = {
        'Nom produit': colCode,
        'Prix de vente': colLibelle,
        'Prix achat': colAchat,
        'Référence': colReference,
        'Code barre': colBarre
    };

    // ✅ Vérifie les colonnes obligatoires uniquement
    const colonnesObligatoires = {
        'Nom produit': colCode,
        'Prix de vente': colLibelle
    };

    for (let [nom, valeur] of Object.entries(colonnesObligatoires)) {
        if (valeur < 0) {
            alert(`⛔ Veuillez sélectionner la colonne "${nom}".`);
            return;
        }
    }

    // 🔍 Vérifie les doublons uniquement parmi les colonnes sélectionnées (valeurs >= 0)
    const valeursActives = Object.values(colonnes).filter(val => val >= 0);
    const valeursUniques = new Set(valeursActives);
    if (valeursUniques.size < valeursActives.length) {
        $('#alertInvalidSaison').fadeIn().delay(4000).fadeOut();
        return;
    }
    const spanErrorLigne = document.getElementById("errorLigne");

    if (!workbookGlobal || !feuille) {
        document.getElementById('errorChoiceFeuille').textContent = "Veuillez d'abord sélectionner un fichier Excel.";
        return;
    } else {
        document.getElementById('errorChoiceFeuille').textContent = "";
        if ($("#ligneDu").val() == 0 || $("#ligneDu").val().trim() == '') {
            $("#ligneDu").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
            return;
        }
        if ($("#ligneAu").val() == 0 || $("#ligneAu").val().trim() == '') {
            $("#ligneAu").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
            return;
        }
        if (ligneDu > ligneAu) {
            if (spanErrorLigne) spanErrorLigne.textContent = "⛔ La ligne de début ne peut pas être supérieure à la ligne de fin.";
            document.getElementById("ligneDu").classList.add("is-invalid");
            document.getElementById("ligneAu").classList.add("is-invalid");
            return;
        } else {
            spanErrorLigne.textContent = "";
            document.getElementById("ligneDu").classList.remove("is-invalid");
            document.getElementById("ligneAu").classList.remove("is-invalid");
        }
    }

    const worksheet = workbookGlobal.Sheets[feuille];
    const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

    const table = document.getElementById("tabComptesImportes");
    const tableHead = table.querySelector("thead");
    const tableBody = table.querySelector("tbody");

    // 🧹 Reset
    tableHead.innerHTML = "";
    tableBody.innerHTML = "";

    // 🧱 Construction du thead
    let headRow = "<tr><th>nom produit</th><th>Prix de vente</th><th>Prix Achat</th><th>Référence</th><th>Code Barre</th></tr>";
    tableHead.innerHTML = headRow;

    // 🔁 Lecture des lignes
    for (let i = ligneDu - 1; i < ligneAu && i < jsonData.length; i++) {
        const row = jsonData[i];
        if (!row || row.length === 0) continue;

        const code = (row[colCode] || "").toString().trim();
        const libelle = (row[colLibelle] || "").toString().trim();

        let achat = "";
        if (colAchat >= 0) {
            let achatRaw = (row[colAchat] || "").toString().trim();
            if (achatRaw.toLowerCase() === "sans") achatRaw = "0";
            achat = achatRaw;
        }

        const reference = colReference >= 0 ? (row[colReference] || "").toString().trim() : "";
        const barre = colBarre >= 0 ? (row[colBarre] || "").toString().trim() : "";

        const tr = `<td>${code}</td><td>${libelle}</td><td>${achat}</td><td>${reference}</td><td>${barre}</td>`;
        const rowElement = document.createElement("tr");
        rowElement.innerHTML = tr;
        tableBody.appendChild(rowElement);
    }

    // 🪟 Affiche la fenêtre iframe modal
    const iframe = document.getElementById('iframeImportPlan');
    iframe.style.display = 'block';
    iframe.style.opacity = 1;
    iframe.style.transform = "translate(-50%, -50%) scale(1)";
    $('#overlayCat').show();

    // 🔁 Données pour détection anomalies
    const jsonDataC = XLSX.utils.sheet_to_json(worksheet, { header: 1 });
    const lignesFiltreesC = jsonDataC.slice(ligneDu - 1, ligneAu);

    chargerComptesAvecAnomalies(
        lignesFiltreesC,
        colCode,
        colLibelle,
        colAchat,
        colReference,
        colBarre
    );

    const listeCodes = [];
    $("#tabComptesImportes tbody tr").each(function () {
        const codeAnom = $(this).find("td").eq(0).text().trim();
        if (codeAnom && !isNaN(codeAnom)) listeCodes.push(codeAnom);
    });
}
function showToast(message) {
    const toastEl = document.getElementById('budgetToast');
    toastEl.querySelector('.toast-body').textContent = message;
    const toast = new bootstrap.Toast(toastEl);
    toast.show();
}



function fermerIframeImport() {
    const iframe = document.getElementById('iframeImportPlan');
    iframe.style.opacity = 0;
    iframe.style.transform = "translate(-50%, -50%) scale(0.8)";
    setTimeout(() => {
        iframe.style.display = 'none';
        document.querySelector("#tabComptesImportes tbody").innerHTML = ""; // optionnel
        $('#overlayCat').hide();
    }, 300);
}
function resetExcelImportFields() {
    document.getElementById('excelFileInput').value = "";
    document.getElementById("nomFichierExcel").value = "";
    const sheetSelect = document.querySelector('.listFeuilleImport');
    sheetSelect.innerHTML = '<option>--</option>';
    document.getElementById("errorChoiceFeuille").textContent = "";
    $('.champSaisiImport').val('0');
    $('.colonneFeuille').val('0').trigger('change');
    workbookGlobal = null;
}
function filterMarge() {
    const dateDebut = $('#debutMarge').val();
    const dateFin = $('#finMarge').val();
    let isAllValid = true;

    isAllValid &= isValidDateTimeLocal(dateDebut, $('#debutMarge'), 'Date de début');
    isAllValid &= isValidDateTimeLocal(dateFin, $('#finMarge'), 'Date de fin');

    if (isAllValid) {
        const start = new Date(dateDebut);
        const end = new Date(dateFin);

        if (end < start) {
            isAllValid = false;
            $('#messageStructMarge').text('La date fin doit être supérieure ou égale à la date début.');
            setTimeout(() => {
                $('#messageStructMarge').text('');
            }, 2500);
        }
    }

    if (isAllValid) {
        const tableSelector = "#table-benefice";
        const $table = $(tableSelector);
        $table.find("tbody").empty();
        showLoader();
        const xhr = new XMLHttpRequest();
        const url = `/CRUD/BeneficeParFacture?dateDebut=${dateDebut}&dateFin=${dateFin}`;

        xhr.open('GET', url, true);
        xhr.responseType = 'json';

        xhr.onprogress = function (e) {
            if (e.lengthComputable) {
                const percent = Math.round((e.loaded / e.total) * 100);
                $("#loading-percent").text(percent + "%");
            } else {
                // Si on ne peut pas calculer, on affiche "..."
                $("#loading-percent").text("...");
            }
        };
        xhr.onload = function () {
            hideLoader(); // Cache le loader à la fin

            const data = xhr.response;

            const rows = [];

            if (!data || data.length === 0) {
                rows.push('<tr><td colspan="5">Aucune donnée.</td></tr>');
            } else {
                data.forEach(item => {
                    const isTotal = item.Client === "TOTAL GÉNÉRAL";
                    const style = isTotal ? ' style="font-weight:bold;background-color:#77B5FE !important;position: sticky;bottom: 0;"' : '';
                    rows.push(`
                            <tr${style}>
                                <td>${item.Facture}</td>
                                <td>${item.Date}</td>
                                <td>${item.Client}</td>
                                <td style="text-align:right">${item.MontantTotal}</td>
                                <td style="text-align:right">${item.Benefice}</td>
                            </tr>
                        `);
                });
            }

            $table.find("tbody").append(rows);

        };

        xhr.onerror = function () {
            hideLoader();
            alert("Erreur lors du chargement des données.");
        };

        xhr.send();


        //$.ajax({
        //    url: '/CRUD/BeneficeParFacture',
        //    type: 'GET',
        //    data: { dateDebut: dateDebut, dateFin: dateFin },
        //    success: function (data) {
        //        alert(data.message)
        //        const rows = [];

        //        if (!data.liste || data.liste.length === 0) {
        //            rows.push('<tr><td colspan="5">Aucune donnée.</td></tr>');
        //        } else {
        //            data.liste.forEach(item => {
        //                const isTotal = item.Client === "TOTAL GÉNÉRAL";
        //                const style = isTotal ? ' style="font-weight:bold;background-color:#77B5FE;"' : '';
        //                rows.push(`
        //                    <tr${style}>
        //                        <td>${item.Facture}</td>
        //                        <td>${item.Date}</td>
        //                        <td>${item.Client}</td>
        //                        <td style="text-align:right">${item.MontantTotal}</td>
        //                        <td style="text-align:right">${item.Benefice}</td>
        //                    </tr>
        //                `);
        //            });
        //        }

        //        populateTable('#table-benefice', [], rows); // headers inutiles ici
        //    },
        //    error: function () {
        //        alert("Erreur lors du chargement des bénéfices.");
        //    }
        //});
    }
}


//function filterMarge() {
//    const dateDebut = $('#debutMarge').val();
//    const dateFin = $('#finMarge').val();
//    let isAllValid = true;

//    isAllValid &= isValidDateTimeLocal(dateDebut, $('#debutMarge'), 'Date de début');
//    isAllValid &= isValidDateTimeLocal(dateFin, $('#finMarge'), 'Date de fin');

//    if (isAllValid) {
//        const start = new Date(dateDebut);
//        const end = new Date(dateFin);

//        if (end < start) {
//            isAllValid = false;
//            $('#messageStructMarge').text('La date fin doit être supérieure ou égale à la date début.');
//            setTimeout(() => {
//                $('#messageStructMarge').text('');
//            }, 2500);
//        }
//    }

//    if (isAllValid) {
//        $.ajax({
//            url: '/CRUD/BeneficeParFacture',
//            type: 'GET',
//            data: { dateDebut: dateDebut, dateFin: dateFin },
//            success: function (data) {
//                alert(data.message)
//                const rows = [];

//                if (!data.liste || data.liste.length === 0) {
//                    rows.push('<tr><td colspan="5">Aucune donnée.</td></tr>');
//                } else {
//                    data.forEach(item => {
//                        const isTotal = item.Client === "TOTAL GÉNÉRAL";
//                        const style = isTotal ? ' style="font-weight:bold;background-color:#77B5FE;"' : '';
//                        rows.push(`
//                            <tr${style}>
//                                <td>${item.Facture}</td>
//                                <td>${item.Date}</td>
//                                <td>${item.Client}</td>
//                                <td style="text-align:right">${item.MontantTotal}</td>
//                                <td style="text-align:right">${item.Benefice}</td>
//                            </tr>
//                        `);
//                    });
//                }

//                populateTable('#table-benefice', [], rows); // headers inutiles ici
//            },
//            error: function () {
//                alert("Erreur lors du chargement des bénéfices.");
//            }
//        });
//    }
//}


function filterCaisseNet() {
    const dateDebut = $('#debutCaisseNet').val();
    const dateFin = $('#finCaisseNet').val();
    let isAllValid = true;

    isAllValid &= isValidDateTimeLocal(dateDebut, $('#debutCaisseNet'), 'Date de début');
    isAllValid &= isValidDateTimeLocal(dateFin, $('#finCaisseNet'), 'Date de fin');

    if (isAllValid) {
        const start = new Date(dateDebut);
        const end = new Date(dateFin);

        if (end < start) {
            isAllValid = false;
            $('#messageStructCaisseNet').text('La date fin doit être supérieure ou égale à la date début.');
            setTimeout(() => {
                $('#messageStructCaisseNet').text('');
            }, 2500);
        }
    }

    if (isAllValid) {
        $.ajax({
            url: '/CRUD/CaisseRegroupee',
            method: 'GET',
            data: {
                dateDebut: dateDebut,
                dateFin: dateFin,
            },
            success: function (data) {
                const $tbody = $('#table-caisse tbody');
                $tbody.empty(); // On vide les anciennes lignes

                if (!data || data.length === 0) {
                    $tbody.append('<tr><td colspan="2">Aucune donnée</td></tr>');
                    return;
                }

                data.forEach((item, index) => {
                    const isCaisseNette = item.Description === "Caisse nette";
                    const bgStyle = isCaisseNette ? ' style="background-color:#ff8c00; font-weight:bold;"' : '';
                    const prefix = isCaisseNette ? '' : '';
                    const montant = item.Montant;

                    const row = `
                    <tr${bgStyle}>
                        <td>${item.Description}</td>
                        <td style="text-align:right">${montant}</td>
                    </tr>`;
                    $tbody.append(row);
                });
            },
            error: function (xhr, status, error) {
                alert("Erreur lors du chargement des données.");
                console.error(error);
            }
        });
    }

}
function parseValeur(val) {
    if (val == null || val === "") return 0;
    try {
        let v = val.toString().trim().replace(/\s/g, '').replace(',', '.');
        return parseFloat(v) || 0;
    } catch (e) {
        return 0;
    }
}
function formatValeurMilier(val) {
    let v = parseValeur(val);

    if (isNaN(v)) return "0";

    const options = {
        minimumFractionDigits: typeValeur === "int" ? 0 : tailleValeur,
        maximumFractionDigits: typeValeur === "int" ? 0 : tailleValeur
    };

    return v.toLocaleString('fr-FR', options).replace(',', '.');

}
function GetCategorieProduit() {
    var check = '';
    var checkSup = '';
    if (droitEdit == "0") {
        check = 'disabled';
    }
    if (droitSupp == "0") {
        checkSup = 'disabled';
    }
    $.ajax({
        url: '/CRUD/GetCategorieproduit',
        method: 'GET',
        dataType: 'json',
        success: function (data) {
            $("#categorieChoix").empty();
            var $select = $('#categorieChoix');
            // 1. Remplir le select
            populateSelect($(".categorieChoix"), 'Tout', data, 'id', 'libelle');
            GetProduit("0");
            $select.on('change', function () {
                GetProduit($(this).val());
            });
            if (Array.isArray(data)) {
                // 3. Préparer les lignes du tableau
                const rows = data.map(item => `
                    <tr>
                        <td hidden>${item.id}</td>
                        <td>${item.libelle}</td>
                        <td style='text-align:center'>
                            <button ${check} class='buttonAct edit' onclick="openEditIframeCategorieProd(this)" id="openEditIframeCategorieProd"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>
                            <button ${checkSup} class='buttonAct sup' onclick="SupIframeCategorieProd(this)" id="SupIframeCategorieProd"><i class="fa-solid fa-trash" style="color:#fff"></i></button>
                        </td>
                    </tr>
                `);

                // 4. Remplir le tableau
                populateTable('#listCategorieProduct', null, rows);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des produits :', error);
        }
    });
}
function GetProduit(categorie) {
    let check = '';
    let checkSup = '';

    if (droitEdit == "0") check = 'disabled';
    if (droitSupp == "0") checkSup = 'disabled';

    // helper: convertit correctement 0/1, "0"/"1", true/false, "true"/"false"
    const toBool = (v) => {
        if (v === true || v === 1) return true;
        if (v === false || v === 0 || v == null) return false;

        const s = String(v).trim().toLowerCase();
        return s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'on';
    };

    $.ajax({
        url: '/CRUD/Getproduit',
        method: 'GET',
        dataType: 'json',
        data: { categorie },
        success: function (data) {
            if (!Array.isArray(data)) {
                console.warn('Format de données inattendu', data);
                populateTable('#productsTable', null, []);
                return;
            }

            const rows = data.map(item => {
                const isChecked = toBool(item.statut);

                return `
                    <tr>
                        <td hidden>${item.idProd ?? ''}</td>
                        <td>${item.codebar ?? ''}</td>
                        <td>${item.reference ?? ''}</td>
                        <td>${item.nom ?? ''}</td>
                        <td hidden>${item.condition ?? ''}</td>
                        <td style="text-align:right">${formatValeurMilier(item.prix ?? 0)}</td>
                        <td style="text-align:right">${formatValeurMilier(item.poids ?? 0)}</td>

                        <td style="text-align:right" hidden>${formatValeurMilier(item.stock ?? 0)}</td>

                        <td style="text-align:right" hidden><img class="thumb" src="${item.logo ?? ''}"  alt="Produit"></td>
                        <td style="text-align:right" hidden><img class="thumb" src="${item.logo2 ?? ''}" alt="Produit"></td>
                        <td style="text-align:right" hidden><img class="thumb" src="${item.logo3 ?? ''}" alt="Produit"></td>
                        <td style="text-align:right" hidden><img class="thumb" src="${item.logo4 ?? ''}" alt="Produit"></td>

                        <td hidden data-audio="${(item.audioPath || '').startsWith('/') || (item.audioPath || '').startsWith('http') ? (item.audioPath || '') : '../' + (item.audioPath || '')}">${item.audioPath ?? ''}</td>
                        <td hidden data-video="${(item.videoPath || '').startsWith('/') || (item.videoPath || '').startsWith('http') ? (item.videoPath || '') : '../' + (item.videoPath || '')}">${item.videoPath ?? ''}</td>

                        <td hidden>${item.categorie ?? ''}</td>
                        <td hidden>${item.statut ?? ''}</td>

                        <td style="text-align:center">
                            <input class="form-check-input" type="checkbox"
                                   disabled
                                   id="check_${item.idProd ?? item.statut ?? ''}"
                                   ${isChecked ? 'checked' : ''}/>
                        </td>

                        <td style="text-align:center">
                            <button ${check} class="buttonAct edit" onclick="openEditIframe(this)" id="EditProd" title="Modifier">
                                <i class="fa-solid fa-pencil" style="color:#fff"></i>
                            </button>
                            <button ${checkSup} class="buttonAct sup" onclick="SupIframe(this)" id="SupProd" title="Supprimer">
                                <i class="fa-solid fa-trash" style="color:#fff"></i>
                            </button>
                        </td>
                    </tr>
                `;
            });

            populateTable('#productsTable', null, rows);
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des produits :', error);
        }
    });
}

function GetCategorie() {
    var check = '';
    var checkSup = '';
    if (droitEdit == "0") {
        check = 'disabled';
    }
    if (droitSupp == "0") {
        checkSup = 'disabled';
    }
    $.ajax({
        url: '/CRUD/GetCategorie',
        method: 'GET',
        dataType: 'json',
        success: function (data) {
            if (data.length == 0) {
                document.getElementById('AjourDepense').disabled = true;
            } else {
                document.getElementById('AjourDepense').disabled = false;
            }
            var $select = $('#categorie');
            var $select2 = $('#categorieAdd');
            $select2.select2();
            setTimeout(() => {
                $('.select2-container').css('z-index', '2010 !important');
            }, 0);
            $(document).on('select2:open', function () {
                $('.select2-container--open').css('z-index', '2010 !important');
            });
            // 1. Remplir le select
            populateSelect($select, 'Tout', data, 'id', 'nom');
            populateSelect($select2, '--choisir catégorie--', data, 'id', 'nom');
            // 2. Ajouter les attributs data personnalisés
            if (Array.isArray(data)) {

                // 3. Préparer les lignes du tableau
                const rows = data.map(item => `
                    <tr>
                        <td hidden width="4%">${item.id}</td>
                        <td>${item.nom}</td>
                        <td>${item.date_c}</td>
                        <td style='text-align:center'>
                            <button ${check} class='buttonAct edit' onclick="openEditIframeCategorie(this)" id="EditCategorie" title="Modifier"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>
                            <button ${checkSup} class='buttonAct sup' onclick="SupIframeCategorie(this)" id="SupCategorie" title="supprimer"><i class="fa-solid fa-trash" style="color:#fff"></i></button>
                        </td>
                    </tr>
                `);

                // 4. Remplir le tableau
                populateTable('#CategorieTable', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des produits :', error);
        }
    });
}
function populateSelect($select, defaultText, data, valueField, textField) {
    $select.empty().append(
        $('<option>', {
            value: '0',
            text: defaultText,
            disabled: false,
            selected: true
        })
    );

    if (Array.isArray(data)) {
        data.forEach(item => {
            $select.append(
                $('<option>', {
                    value: item[valueField],
                    text: item[textField]
                })
            );
        });
    }
}
function populateTable(tableId, headers, rows) {
    const $tbody = $(`${tableId} tbody`);
    if ($.fn.DataTable.isDataTable(tableId)) {
        $(tableId).DataTable().destroy();
        $tbody.empty();
    }

    rows.forEach(row => $tbody.append(row));
    initDataTable(tableId);
}

function initDataTable(selector) {
    $(selector).DataTable({
        pageLength: 10,
        lengthMenu: [[10, 50, 100, 150, 200, -1], [10, 50, 100, 150, 200, "Tous"]],
        responsive: true,
        lengthChange: true,
        ordering: false,
        language: {
            lengthMenu: "Afficher _MENU_ entrées",
            emptyTable: "Aucun élément trouvé",
            info: "Affichage _START_ à _END_ de _TOTAL_ entrées",
            loadingRecords: "Chargement...",
            processing: "En cours...",
            search: '<i class="fa fa-search" aria-hidden="true"></i>',
            searchPlaceholder: "Rechercher...",
            zeroRecords: "Aucun élément correspondant trouvé",
            paginate: {
                first: "Premier",
                last: "Dernier",
                next: "Suivant",
                previous: "Précédent"
            }
        }
    });
    $(selector).removeClass("dataTable");
}

function resetCategorie() {
    $("#libelleCat").val('');
    $("#editIdCate").val('');
    $('.input_focus').siblings('span.erreur').hide();
}
////Appliquer un séparateur de millier
function separateur_mil(nStr) {
    if (!nStr || isNaN(nStr)) return nStr;
    nStr = nStr.toString();
    let [x1, x2 = ""] = nStr.split('.');
    x2 = x2 ? '.' + x2 : '';
    const rgx = /(\d+)(\d{3})/;
    while (rgx.test(x1)) {
        x1 = x1.replace(rgx, '$1' + ' ' + '$2');
    }
    return x1 + x2;
}
function formatChiffreInput(input) {
    input.addEventListener('keydown', function (event) {
        const key = event.key;
        const isNumber = /^[0-9]$/.test(key);
        const isAllowedKey = (
            isNumber ||
            key === 'Backspace' ||
            key === 'Delete' ||
            key === 'ArrowLeft' ||
            key === 'ArrowRight' ||
            key === 'ArrowUp' ||
            key === 'ArrowDown' ||
            key === 'Tab'
        );

        if (!isAllowedKey) {
            event.preventDefault();
        }
    });
}
function formatChiffreInputAvecSepMilier(input, decimals = 2) {
    const dec = Number.isInteger(decimals) && decimals >= 0 ? decimals : 2;

    const isCtrlCombo = (e) =>
        e.ctrlKey || e.metaKey; // autorise Ctrl/⌘ + A/C/V/X

    // Nettoyage commun: retire espaces, remplace , -> . , enlève tout sauf [0-9 .],
    // garde un seul point, et tronque la partie décimale à `dec`
    const sanitize = (raw) => {
        let v = String(raw ?? '');

        // 1) pas d'espaces, ',' -> '.'
        v = v.replace(/\s+/g, '').replace(/,/g, '.');

        // 2) retire tout sauf chiffres et point
        v = v.replace(/[^0-9.]/g, '');

        // 3) si decimals = 0, aucun point
        if (dec === 0) {
            v = v.replace(/\./g, '');
            return v;
        }

        // 4) garder un seul point
        const firstDot = v.indexOf('.');
        if (firstDot !== -1) {
            v = v.slice(0, firstDot + 1) + v.slice(firstDot + 1).replace(/\./g, '');
        }

        // 5) tronquer à `dec` chiffres après le point
        if (v.includes('.')) {
            const [intPart, fracPart = ''] = v.split('.');
            v = intPart + '.' + fracPart.slice(0, dec);
        }

        // 6) si ça commence par ".", on préfixe 0
        if (v.startsWith('.')) v = '0' + v;

        return v;
    };

    // Filtre clavier
    input.addEventListener('keydown', function (e) {
        const key = e.key;
        const isDigit = /^[0-9]$/.test(key);
        const allowedNav = ['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', 'Home', 'End'];

        // Autoriser séquences Ctrl/⌘ (A, C, V, X, Z, Y)
        if (isCtrlCombo(e)) return;

        // Autoriser chiffres, navigation
        if (isDigit || allowedNav.includes(key)) return;

        // Autoriser '.' et ',' (mais pas un second séparateur ni si dec==0)
        if ((key === '.' || key === ',') && dec > 0) {
            const selStart = input.selectionStart ?? 0;
            const selEnd = input.selectionEnd ?? 0;
            const current = input.value;
            // remplace ',' par '.' dans le test
            const hasDot = current.includes('.') || current.includes(',');
            const selectionCoversDot =
                hasDot &&
                current.slice(selStart, selEnd).includes('.') || current.slice(selStart, selEnd).includes(',');

            // si un point existe déjà et qu'on n'est pas en train de le remplacer par une sélection, on bloque
            if (hasDot && !selectionCoversDot) {
                e.preventDefault();
                return;
            }
            return; // autorisé
        }

        // bloquer tout le reste
        e.preventDefault();
    });

    // Normalisation à chaque input (tape, coller, drag&drop…) + sur keyup pour la virgule
    const normalize = () => {
        const before = input.value;
        const after = sanitize(before);
        if (after !== before) input.value = after;
    };

    input.addEventListener('input', normalize);
    input.addEventListener('keyup', normalize);

    // Sécurise aussi le coller (au cas où)
    input.addEventListener('paste', () => {
        // attendre que le contenu soit collé puis nettoyer
        setTimeout(normalize, 0);
    });
}


function showLoader() {
    percent = 0;
    $("#loading-percent").text("0%");
    $("#overlay-loading").fadeIn();

    // Démarre l'animation du pourcentage
    interval = setInterval(() => {
        percent += 100 / (estimationMs / 100);
        if (percent >= 99) percent = 99; // on bloque à 99% avant fin réelle
        $("#loading-percent").text(Math.floor(percent) + "%");
    }, 100);
}

function hideLoader() {
    clearInterval(interval);
    $("#loading-percent").text("100%");
    setTimeout(() => {
        $("#overlay-loading").fadeOut();
    }, 300); // court délai pour laisser afficher 100%
}

document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && typeof forceCleanupOverlays === 'function') forceCleanupOverlays();
});
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { forceCleanupOverlays(); });
} else {
    forceCleanupOverlays();
}



