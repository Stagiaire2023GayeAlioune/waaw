
//let typeValeur = "int"; // ou "int"
let typeValeur = "float"; // ou "int"
let tailleValeur = 2;
let orderNum = sessionStorage.getItem('orderNumber');
// Après le rendu du tableau
/*setTimeout(() => {
    const orderToOpen = sessionStorage.getItem('orderNumber');
    if (!orderToOpen) return; // Rien à ouvrir automatiquement

    // Recherche dans la colonne 1 (OrderNumber)
    const table = document.querySelector('#tabImpaye tbody');
    if (!table) return;

    const rows = table.querySelectorAll('tr');
    for (const row of rows) {
        const firstCol = row.cells[1]?.textContent?.trim(); // colonne 1 = index 1
        if (firstCol === orderToOpen) {
            // Trouve le bouton "Éditer" dans cette ligne
            const editBtn = row.querySelector('button[onclick*="openEditVente"]');
            if (editBtn) {
                alert(orderToOpen)
                // Appelle la fonction d’édition automatiquement
                openEditVente(editBtn);

                // Optionnel : faire défiler vers la ligne
                row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }

            // Nettoyer la clé pour éviter répétition
            sessionStorage.removeItem('orderNumber');
            break;
        }
    }
}, 2400); // léger délai pour s’assurer que le tableau est bien rendu*/
document.addEventListener("DOMContentLoaded", function () {

    const orderNumber = sessionStorage.getItem('orderNumber');

    if (orderNumber) {
        $.ajax({
            url: '/CRUD/getCommandeVente',
            data: { numero: orderNumber },
            success: function (data) {

                console.log(data)
                if (data.length === 0) return;
                var row = data[0]; // ← ligne unique

                // Lecture directe comme un DataRow
                var orderId = row['OrderId'];
                var nomClient = row['NomClient'];
                var telClient = row['TelClient'];
                var email = row['email'];
                var adresse = row['AdresseClient'];
                var finalTotal = row['FinalTotal'];
                var restant = row['Montant_Restant'];
                var verse = row['Montant_verse'];
                var orderDate = row['OrderDate'];
                var orderNum = row['OrderNumber'];
                var poid = row['poid'];
                var tva_ = row['tva'];
                var remise_ = row['remise'];
                var memo = row['memo'];
                var nomUser = row['nom_completU'];
                var phoneUt = row['phoneUt'];
                var idC = row['idC'];
                console.log(orderId + '\nClient :' + nomClient);
                // Utilisation directe
                let editInvoice;

                if (translator.getCurrentLanguage() === 'fr') {
                    editInvoice = 'Modifier la facture :';
                } else if (translator.getCurrentLanguage() === 'en') {
                    editInvoice = 'Edit Invoice :';
                } else {
                    editInvoice = 'تحرير الفاتورة';
                }


                document.getElementById('titreFact').textContent = editInvoice + orderNum;
                $("#OrderNumber").val(orderNum);
                $("#orderID").val(row['OrderId']);
                GetDetailProd(row['OrderId']);
                if (formatValeurMilier(tva_) > 0) {
                    document.getElementById('tva').checked = true;
                    document.getElementById('taux').disabled = false;
                } else {
                    document.getElementById('tva').checked = false;
                    document.getElementById('taux').disabled = true;
                }
                if (formatValeurMilier(remise_) > 0) {
                    document.getElementById('remise').checked = true;
                    document.getElementById('remiseTaux').disabled = false;
                } else {
                    document.getElementById('remise').checked = false;
                    document.getElementById('remiseTaux').disabled = true;
                }

                const montantTotal = formatValeurMilier(finalTotal);
                const tva = formatValeurMilier(tva_);
                const remise = formatValeurMilier(remise_);

                // Calcul du sous-total
                const subTotal = montantTotal - tva + remise;

                // Calculs des pourcentages
                const taxRate = tva > 0 ? Math.round((tva / subTotal) * 100) : 0;
                const remiseRate = remise > 0 ? Math.round((remise / subTotal) * 100) : 0;

                $("#taux").val(taxRate);
                $("#remiseTaux").val(remiseRate);
                $("#memo").val(memo);
                document.getElementById('montantTaxe').textContent = formatValeurMilier(tva_);
                document.getElementById('montantRemise').textContent = formatValeurMilier(remise_);
                document.getElementById('totalWeight').textContent = formatValeurMilier(poid);
                document.getElementById('totalAmount').textContent = formatValeurMilier(finalTotal);
                document.getElementById('totalAmountTop').textContent = formatValeurMilier(finalTotal);
                $("#montantVerse").val(verse);

                setTimeout(function () {
                    $("#client").val(idC).trigger('change');
                },1200)
                document.getElementById('Enregistrer').textContent = "Edit Invoice";
                document.getElementById('ticketCaisseAdd').textContent = "Modifier Ticket";
                document.getElementById('resetFacture').style.visibility = "visible";
            }
        });
        sessionStorage.removeItem('orderNumber');
    }

});
const productSelect = document.getElementById("productSelect");
const tableBody = document.querySelector("#productTable tbody");
const barcodeInput = document.getElementById("barcode");
const tauxInput = document.getElementById("taux");
const remiseInput = document.getElementById("remiseTaux");
const montantTaxe = document.getElementById("montantTaxe");
const montantRemise = document.getElementById("montantRemise");
var ticket_Fact = false; //par default Save Invoice A4
var invoiceData = {};
//invoiceData = {
//    OrderNumber: '5578215140',
//    OrderDate: '15 Mars 2025 17h35min',
//    Denomination: 'Résidence Téranga Confort',
//    Adresse: 'Thies en Face Lycee Malick Sy',
//    Phone: '77 896 52 14',
//    Phone2: '76 854 12 58',
//    NomClient: 'Mactar Diokané',
//    AdresseClient: 'Takhikaw, angle Mor Dakere',
//    TelClient: '78 254 89 45',
//    tabList: [
//        {
//            reference: 'GR 475184',
//            qte: 17,
//            NomMarch: 'Hamburger Royal avec piment et dakhar',
//            pu: 1900,
//            montant: 32300
//        },
//        {
//            reference: 'FR 897545',
//            qte: 28,
//            NomMarch: 'Poulet grillé au four ak roof',
//            pu: 7800,
//            montant: 218400
//        },
//        {
//            reference: 'OR 48746',
//            qte: 75,
//            NomMarch: 'Chawarma Poulet braisé',
//            pu: 3800,
//            montant: 285000
//        }
//    ],
//    montantTotal: 632126,
//    tva: 96426,
//    remise: 0
//};
var droitAjout = $("#droitAjout").val();
var droitEdit = $("#droitEdit").val();
var droitSupp = $("#droitSup").val();
const today = new Date();
const yyyy = today.getFullYear();

//Filtrage de vente sur les date
document.getElementById('Datedebut').value = `${yyyy}-01-01`;
document.getElementById('DateFin').value = `${yyyy}-12-31`;
$("#Datedebut,#DateFin").change(function () {
    $('#messageStruct').html('');
})
$("#Datedebut,#DateFin").keyup(function () {
    $('#messageStruct').html('');
})

chargerDetailActivite();
GetProduit();
GetClient();
GetDataVente();
if (typeof ReportUtils !== 'undefined' && ReportUtils.createReportActionBar) {
    setTimeout(function () {
        var bar1 = document.getElementById('saleFacturesRestantesActionBar');
        var bar2 = document.getElementById('saleFacturesPayeesActionBar');
        if (bar1) bar1.innerHTML = ReportUtils.createReportActionBar('saleFacturesRestantesPrintArea', 'Factures restantes (Ventes)', 'factures_restantes_ventes', { dateDebutElId: 'Datedebut', dateFinElId: 'DateFin' });
        if (bar2) bar2.innerHTML = ReportUtils.createReportActionBar('saleFacturesPayeesPrintArea', 'Factures payées (Ventes)', 'factures_payees_ventes', { dateDebutElId: 'Datedebut', dateFinElId: 'DateFin' });
    }, 500);
}
var productPrice = document.getElementById('productPrice');
var barCode = document.getElementById('productBarcode');
var poids = document.getElementById('productWeight');
var montantVerse_ = document.getElementById('montant_a_verser');
formatChiffreInputAvecSepMilier(productPrice);
formatChiffreInputAvecSepMilier(poids);
//formatChiffreInputAvecSepMilier(montantVerse_);
formatChiffreInput(barCode);
$("#montant_a_verser").on("input", function () {
    let val = this.value;
    let erreur = false;
    const $input = $(this);
    const $erreurLabel = $input.siblings('span.erreur');
    const montantTotal = parseFloat($("#resteAPayer").text().replace(/\s/g, '').replace(',', '.')) || 0;

    if (typeValeur === "float") {
        // Nettoyer la valeur
        val = val.replace(/,/g, '.');
        const firstDotIndex = val.indexOf(".");
        if (firstDotIndex !== -1) {
            val = val.slice(0, firstDotIndex + 1) + val.slice(firstDotIndex + 1).replace(/\./g, '');
        }

        // Limiter les chiffres
        const parts = val.split(".");
        parts[0] = parts[0].slice(0, 7); // 7 chiffres avant la virgule
        if (parts[1]) parts[1] = parts[1].slice(0, 2); // 2 chiffres après
        this.value = parts.join(".");

        // Validation du montant
        if (!isMontantValide(this.value)) {
            erreur = true;
        } else {
            const montantVerse = parseFloat(this.value) || 0;
            if (montantVerse > montantTotal) {
                erreur = true;
                $erreurLabel.text('Payment cannot exceed the amount due.').css('display', 'block');
            }
        }

        // Si pas d'erreur, cacher le message
        if (!erreur) {
            $erreurLabel.css('display', 'none');
        }
    }
    else if (typeValeur === "int") {
        val = val.replace(/\D/g, '').slice(0, 7); // 7 chiffres max
        this.value = val;
        const montantVerse = parseInt(val) || 0;
        if (montantVerse > montantTotal) {
            erreur = true;
            $erreurLabel.text('Payment cannot exceed the amount due.').css('display', 'block');
        } else {
            $erreurLabel.css('display', 'none');
        }
    }

    $('#validerVersement').prop('disabled', erreur);
});

$("#reference").keyup(function () {
    this.value = this.value.toUpperCase();
})
$('.input_focus').keyup(function () {
    $(this).siblings('span.erreur').css('display', 'none');
    $('#orderItemError').html('');
})
$('.input_focus').change(function () {
    $(this).siblings('span.erreur').css('display', 'none');
    $('#orderItemError').html('');
})

if (droitAjout == "1") {
    document.getElementById('Enregistrer').disabled = false;
    document.getElementById('ticketCaisseAdd').disabled = false;
    document.getElementById('Save').disabled = false;
    document.getElementById('productSelect').disabled = false;
    document.getElementById('barcode').disabled = false;
    document.getElementById('client').disabled = false;
    document.getElementById('AjourClient').disabled = false;
    document.getElementById('AjourProduit').disabled = false;
} else {
    document.getElementById('Enregistrer').disabled = true;
    document.getElementById('ticketCaisseAdd').disabled = true;
    document.getElementById('Save').disabled = true;
    document.getElementById('productSelect').disabled = true;
    document.getElementById('barcode').disabled = true;
    document.getElementById('client').disabled = true;
    document.getElementById('AjourClient').disabled = true;
    document.getElementById('AjourProduit').disabled = true;
}
setTimeout(function () {
    $("#barcode").focus();
}, 200)
let ligneActive = null;
//Vente
function openEditVente(btn) {
    reset();
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");

    // Marquer la commande comme validée (statutCommande=1) pour qu'elle disparaisse de la liste des commandes en attente
    const orderNumber = cells.eq(1).text().trim();
    if (orderNumber) {
        fetch('/CRUD/ConfirmOrder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            credentials: 'same-origin',
            body: new URLSearchParams({ orderId: orderNumber })
        })
            .then(res => res.json())
            .then(json => { if (!json || !json.success) console.warn('ConfirmOrder:', json?.message || 'Échec'); })
            .catch(err => console.warn('ConfirmOrder (réseau):', err));
    }

    let editInvoice;

    if (translator.getCurrentLanguage() === 'fr') {
        editInvoice = 'Modifier la facture :';
    } else if (translator.getCurrentLanguage() === 'en') {
        editInvoice = 'Edit Invoice :';
    } else {
        editInvoice = 'تحرير الفاتورة';
    }


    document.getElementById('titreFact').textContent = editInvoice + cells.eq(1).text();
    $("#OrderNumber").val(cells.eq(1).text());
    var idV = cells.eq(0).text();
    $("#orderID").val(idV);
    GetDetailProd(idV);
    if (formatValeurMilier(cells.eq(9).text()) > 0) {
        document.getElementById('tva').checked = true;
        document.getElementById('taux').disabled = false;
    } else {
        document.getElementById('tva').checked = false;
        document.getElementById('taux').disabled = true;
    }
    if (formatValeurMilier(cells.eq(10).text()) > 0) {
        document.getElementById('remise').checked = true;
        document.getElementById('remiseTaux').disabled = false;
    } else {
        document.getElementById('remise').checked = false;
        document.getElementById('remiseTaux').disabled = true;
    }

    const montantTotal = formatValeurMilier(cells.eq(3).text().replace(/\s/g, ''));
    const tva = formatValeurMilier(cells.eq(9).text().replace(/\s/g, ''));
    const remise = formatValeurMilier(cells.eq(10).text().replace(/\s/g, ''));

    // Calcul du sous-total
    const subTotal = montantTotal - tva + remise;

    // Calculs des pourcentages
    const taxRate = tva > 0 ? Math.round((tva / subTotal) * 100) : 0;
    const remiseRate = remise > 0 ? Math.round((remise / subTotal) * 100) : 0;

    $("#taux").val(taxRate);
    $("#remiseTaux").val(remiseRate);
    $("#memo").val(cells.eq(8).text());
    document.getElementById('montantTaxe').textContent = formatValeurMilier(cells.eq(9).text());
    document.getElementById('montantRemise').textContent = formatValeurMilier(cells.eq(10).text());
    document.getElementById('totalWeight').textContent = formatValeurMilier(cells.eq(11).text());
    document.getElementById('totalAmount').textContent = formatValeurMilier(cells.eq(3).text());
    document.getElementById('totalAmountTop').textContent = formatValeurMilier(cells.eq(3).text());
    $("#montantVerse").val(cells.eq(5).text().replace(/\s/g, ''));

    $("#client").val(cells.eq(12).text()).trigger('change');
    document.getElementById('Enregistrer').textContent = "Edit Invoice";
    document.getElementById('ticketCaisseAdd').textContent = "Modifier Ticket";

    document.getElementById('resetFacture').style.visibility = "visible";
    document.getElementById('closeVente').click();
}
//Versement
function openVerseVente(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    var orderID = cells.eq(0).text();
    $("#orderIDEdit").val(orderID);
    GetDetailVersement(orderID);
    document.getElementById('numFact').textContent = "N° " + cells.eq(1).text();
    document.getElementById('dateFact').textContent = cells.eq(6).text();
    document.getElementById('resteAPayer').textContent = formatValeurMilier(cells.eq(4).text());
    document.getElementById('montantNetTTC').textContent = formatValeurMilier(cells.eq(3).text());
    $("#montant_a_verser").val(cells.eq(4).text().replace(/\s/g, ''));
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#versementModal').addClass('show');
}
//ouverture suppression facture
function openSupVente(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    var orderID = cells.eq(0).text();
    $("#deleteFactId").val(orderID);
    GetDetailVersement(orderID);
    document.getElementById('nomFactSup').textContent = "N° " + cells.eq(1).text();
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#deleteSupFactModal').addClass('show');
}

function openPrintVente(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    var id = cells.eq(0).text();
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'JSON',
        contentType: 'application/json; charset=utf-8',
        data: {
            orderId: id,
        },
        url: '/CRUD/GetDetailPrint',
        success: function (data) {
            handleInvoiceSuccess(data);
        }
    });
}
function fermerVerseIframe() {
    $('#versementModal').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}
//Produit
function openEditIframe(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    document.getElementById('titleProd').textContent = "Edit Product";
    const cells = row.find("td");
    $('#editId').val(cells.eq(0).text());
    $('#productBarcode').val(cells.eq(1).text());
    $('#reference').val(cells.eq(2).text());
    $('#productName').val(cells.eq(3).text());
    $('#condition').val(cells.eq(4).text());
    $('#productPrice').val(cells.eq(5).text());
    $('#productWeight').val(cells.eq(6).text());

    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframe').addClass('show');
}
//Client
function openEditIframeClient(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    document.getElementById('titleCl').textContent = "Modifier Client";
    const cells = row.find("td");
    $('#editIdCl').val(cells.eq(0).text());
    $('#nomComplet').val(cells.eq(1).text());
    $('#phone').val(cells.eq(2).text());
    $('#adresse').val(cells.eq(3).text());
    $('#observation').val(cells.eq(5).text());
    $('#email').val(cells.eq(6).text());

    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeClient').addClass('show');
}
function SupIframe(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deleteProdId").val(cells.eq(0).text());
    $("#deleteProdMsg").html("Do you want to delete Article? :<strong>" + cells.eq(3).text() + "</strong>");

    $('#overlay').show();             // afficher l’overlay
    $('#deleteProdModal').addClass('show');
}
function SupIframeClient(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deleteClId").val(cells.eq(0).text());
    $("#deleteProdMsgCl").html("Do you want to delete Client? :<strong>" + cells.eq(1).text() + "</strong>");

    $('#overlay').show();             // afficher l’overlay
    $('#deleteProdModalCl').addClass('show');
}

function fermerEditIframe() {
    $('#editIframe').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}
function fermerEditIframeClient() {
    $('#editIframeClient').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}
function fermerSupIframe() {
    $('#deleteProdModal').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
    document.getElementById('bloquerSup').textContent = "";
}
function fermerSupIframeCl() {
    $('#deleteProdModalCl').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
    document.getElementById('bloquerSupCl').textContent = "";
}
function fermerSupIframeFact() {
    $('#deleteSupFactModal').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}
function AjourProduit() {
    resetProduit();
    document.getElementById('titleProd').textContent = "Add product";
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframe').addClass('show');
}
function AjourClient() {
    resetClient();
    document.getElementById('titleCl').textContent = "Add customer";
    $('.erreur').text('');
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeClient').addClass('show');
}
function resetClient() {
    $("#editIdCl").val("");
    $("#nomComplet").val("");
    $("#adresse").val("");
    $("#phone").val("");
    $("#observation").val("");
    $('.input_focus').siblings('span.erreur').hide();
}
function resetProduit() {
    $('#editId').val("");
    $('#productName').val("");
    $('#productPrice').val("");
    $('#productWeight').val("");
    $('#productBarcode').val("");
    $('#condition').val("");
    $('#reference').val("");
    $('.input_focus').siblings('span.erreur').hide();
}
function validatePrix($input, decimals = 2) {
    const raw = ($input.val() || "")
        .replace(/\s/g, "")      // enlève espaces
        .replace(/,/g, ".");     // virgule -> point

    if (raw === "") return { ok: false, reason: "empty" };

    // nombre strict: chiffres, option . + 1..dec chiffres (interdit "275.")
    const re = new RegExp("^\\d+(?:\\.\\d{1," + decimals + "})?$");
    if (!re.test(raw)) return { ok: false, reason: "format" };

    const n = Number(raw);
    if (!Number.isFinite(n)) return { ok: false, reason: "format" };
    if (n <= 0) return { ok: false, reason: "zero" };

    return { ok: true, value: n };
}
function EnregistrerModifProduit() {
    var isAllValid = true;
    var idProduit = $("#editId").val();
    var nomProduit = $("#productName").val();
    var poids = $("#productWeight").val().replace(/\s/g, '');
    var codeBar = $("#productBarcode").val();
    var condition = $("#condition").val();
    var prix = $("#productPrice").val().replace(/\s/g, '');
    var reference = $("#reference").val();
    if (nomProduit.trim() == '') {
        isAllValid = false;
        $("#productName").siblings('span.erreur').html('required field').css('display', 'block');
    }
    // ... avant l'ajax
    const $prix = $("#productPrice");
    const raw = ($prix.val() || "").trim();
    const clean = raw.replace(/\s+/g, "").replace(/,/g, ".");

    if (clean === "") {
        isAllValid = false;
        return $prix.siblings("span.erreur").html("required field").show();
    }

    // cas spécifique : finit par . ou ,
    if (/[.,]$/.test(raw)) {
        isAllValid = false;
        return $prix.siblings("span.erreur")
            .html("number cannot end with '.' or ',' (ex: 123.45)")
            .show();
    }

    // max 2 décimales (ajuste {1,2} si besoin)
    if (!/^\d+(?:\.\d{1,2})?$/.test(clean) || Number(clean) <= 0) {
        isAllValid = false;
        $prix.siblings("span.erreur").html("invalid number (ex: 123.45)").show();
    } else {
        $prix.siblings("span.erreur").hide();
    }


    if (isAllValid) {
        const objData = {
            id: idProduit,
            libelle: nomProduit,
            poidsTotal: poids,
            codeBar: codeBar,
            condition: condition,
            prixVente: prix,
            reference: reference,
        }

        document.getElementById('SaveProd').disabled = true;
        document.getElementById('CloseProd').disabled = true;
        $.ajax({
            url: "/CRUD/Add_EditProd",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(objData),
            success: function (data) {
                if (data.success == true) {
                    $('.alert_Param').removeClass("hide").addClass("show showAlert");
                    $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                    GetProduit();
                    displayProducts();
                    if (idProduit == "") {
                        resetProduit();
                    } else {
                        setTimeout(function () {
                            fermerEditIframe();
                        }, 2500)
                    }
                    setTimeout(function () {
                        document.getElementById('SaveProd').disabled = false;
                        document.getElementById('CloseProd').disabled = false;
                        $('.alert_Param').addClass("hide").removeClass("show");
                    }, 2500);
                }
            },
            error: function (error) {
                alert("Error sending data.");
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
    var phone = $("#phone").val();
    var observation = $("#observation").val();

    // Réinitialiser les messages d'erreur
    $(".erreur").html('').css('display', 'none');

    // Validation du nom
    if (nomClient.trim() === '') {
        isAllValid = false;
        $("#nomComplet").siblings('span.erreur').html('required field').css('display', 'block');
    }

    // Validation de l'email
    if (email.trim() !== '') {
        var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            isAllValid = false;
            $("#email").siblings('span.erreur').html("Invalid Email").css('display', 'block');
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
                alert("Error sending data.");
                console.error(error);
            }
        });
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
                GetProduit();
                displayProducts();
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
            alert("Error while deleting");
        }
    });
}
//Delete Invoice
function confirmDeleteFact() {
    const id = $('#deleteFactId').val();

    document.getElementById('ouiSupFact').disabled = true;
    document.getElementById('nonSupFact').disabled = true;
    $.ajax({
        url: '/CRUD/DeleteFacture',
        method: 'POST',
        data: { idVente: id },
        success: function (data) {
            document.getElementById('ouiSupFact').disabled = false;
            document.getElementById('nonSupFact').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                GetDataVente();
                setTimeout(function () {
                    fermerSupIframeFact();
                    $('.alert_Param').addClass("hide").removeClass("show");
                }, 2500);
            }
        },
        error: function () {
            alert("Error while deleting");
        }
    });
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
            alert("Error while deleting");
        }
    });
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
var validerVersement = function () {
    var orderID = $("#orderIDEdit").val();
    var montantRestant = document.getElementById('resteAPayer').textContent.replace(/\s/g, '');
    var montantAvance = $("#montant_a_verser").val().replace(/\s/g, '');
    if ($("#montant_a_verser").val().trim() == '' || $("#montant_a_verser").val() == 0) {
        $("#montant_a_verser").siblings('span.erreur').html('required field').css('display', 'block');
        return;
    }
    if (parseInt(montantAvance) > parseInt(montantRestant)) {
        $("#montant_a_verser").siblings('span.erreur').html('greater than the remaining amount').css('display', 'block');
        return;
    }
    const objData = {
        OrderId: orderID,
        montantVerse: montantAvance
    }
    document.getElementById('validerVersement').disabled = true;
    $.ajax({
        url: "/CRUD/ajout_transaction",
        type: "POST",
        contentType: "application/json; charset=utf-8",
        data: JSON.stringify(objData),
        success: function (data) {
            $('.alert_Param').removeClass("hide");
            $('.alert_Param').addClass("show");
            $('.alert_Param').addClass("showAlert");
            $(".result_Param").html('<font style="color:#ce8500">Payment successfully registered</font>');
            GetDetailVersement(orderID);
            GetDataVente();
            handleInvoiceSuccess(data);

            setTimeout(function () {
                document.getElementById('validerVersement').disabled = false;
                $('.alert_Param').addClass("hide");
                $('.alert_Param').removeClass("show");
                fermerVerseIframe();
            }, 2500)
        },

        error: function (error) {
            alert("Error sending data.");
            console.error(error);
        }
    });
}
var Enregistrer = function () {
    var isAllValid = true;
    var objData = {};
    var listOfAffect = [];
    var tva = document.getElementById("montantTaxe").textContent.replace(/\s/g, '');
    var remise = document.getElementById("montantRemise").textContent.replace(/\s/g, '');
    var montantTotal = document.getElementById("totalAmount").textContent.replace(/\s/g, '');
    var poidsTotal = document.getElementById("totalWeight").textContent.replace(/\s/g, '');
    var memo = $("#memo").val();
    var client = $("#client").val();
    var montantVerse = $("#montantVerse").val().replace(/\s/g, '');
    var montantRestant = $("#montantRestant").val().replace(/\s/g, '');
    if ($("#taux").val() > 100) {
        isAllValid = false;
        $("#taux").siblings('span.erreur').html('limited to 100%').css('display', 'block');
    }
    if ($("#remiseTaux").val() > 100) {
        isAllValid = false;
        $("#remiseTaux").siblings('span.erreur').html('limited to 100%').css('display', 'block');
    }
    if ($('#productTable tbody tr').length === 0) {
        isAllValid = false;
        let orderItemError;

        if (translator.getCurrentLanguage() === 'fr') {
            orderItemError = 'Au moins un article est requis.';
        } else if (translator.getCurrentLanguage() === 'en') {
            orderItemError = 'At least 1 order item required.';
        } else {
            orderItemError = 'مطلوب طلب عنصر واحد على الأقل.';
        }
        document.getElementById('orderItemError').textContent = orderItemError;
    } else {
        document.getElementById('orderItemError').textContent = "";
    }
    if (client != "0") {
        if (parseValeur(montantVerse) > parseValeur(montantTotal)) {
            isAllValid = false;
            $("#montantVerse").siblings('span.erreur').html('must not exceed total amount').css('display', 'block');
        }
    }
    if (isAllValid) {
        $("#productTable tbody tr").each(function () {
            var $row = $(this);
            var OrderDetailAffect = {};

            OrderDetailAffect.code = $row.find('td:eq(0)').text().trim();
            OrderDetailAffect.qte = $row.find("td:eq(3) input").val();
            OrderDetailAffect.pu = $row.find("td:eq(4) input").val();
            OrderDetailAffect.montant = $row.find('td:eq(5)').text().trim().replace(/\s/g, '');
            OrderDetailAffect.stock = $row.find('td:eq(6)').text().trim().replace(/\s/g, '');
            listOfAffect.push(OrderDetailAffect);
        });

        objData.OrderId = $("#orderID").val();
        objData.OrderNumber = $("#OrderNumber").val();
        objData.Valtva = $("#taux").val();
        objData.Valremise = $("#remiseTaux").val();
        objData.tva = tva;
        objData.remise = remise;
        objData.montantTotal = montantTotal;
        objData.montantVerse = montantVerse;
        objData.montantRestant = montantRestant;
        objData.poidsTotal = poidsTotal;
        objData.client = client;
        objData.memo = memo;
        objData.tabList = listOfAffect;
        document.getElementById('Enregistrer').disabled = true;
        document.getElementById('ticketCaisseAdd').disabled = true;
        document.getElementById('Save').disabled = true;
        if (ticket_Fact == false) {  //format A4
            document.getElementById('Enregistrer').textContent = "Traitement In progress...";
        } else {  //format ticket
            document.getElementById('ticketCaisseAdd').textContent = "Traitement In progress...";
        }
        var Linkurl = "";
        if ($("#orderID").val().trim() == '') {
            Linkurl = '/CRUD/ajout_vente';
        } else {
            Linkurl = '/CRUD/editionFacture';
        }
        $.ajax({
            async: true,
            type: 'POST',
            dataType: 'JSON',
            contentType: 'application/json; charset=utf-8',
            data: JSON.stringify(objData),
            url: Linkurl,
            success: function (data) {
                document.getElementById('Datedebut').value = `${yyyy}-01-01`;
                document.getElementById('DateFin').value = `${yyyy}-12-31`;
                GetDataVente();
                GetProduit();
                displayProducts();
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                var message = "";
                if ($("#orderID").val().trim() == '') {
                    message = "Facture ajoutée avec succès";
                } else {
                    message = "Facture modifiée avec succès";
                }
                $(".result_Param").html('<font style="color:#ce8500">' + message + '</font>');
                setTimeout(function () {
                    document.getElementById('Enregistrer').disabled = false;
                    document.getElementById('ticketCaisseAdd').disabled = false;
                    document.getElementById('Save').disabled = false;
                    $('.alert_Param').addClass("hide").removeClass("show");
                    reset();
                }, 2500);

                if (ticket_Fact == false) {
                    //document.getElementById('Enregistrer').textContent = "Save Invoice";
                    handleInvoiceSuccess(data);
                } else {
                    //document.getElementById('ticketCaisseAdd').textContent = "Cash Receipt";

                    invoiceData = {
                        logo: data.logo,
                        OrderNumber: data.OrderNumber,
                        OrderDate: data.OrderDateTicket, // Date + Heure
                        Denomination: data.Denomination || '',
                        Adresse: data.Adresse || '',
                        ninea: data.ninea || '',
                        RegCommerce: data.RegCommerce || '',
                        Phone: data.Phone || '',
                        Phone2: data.Phone2 || '',
                        NomClient: data.NomClient || '',
                        AdresseClient: data.AdresseClient || '',
                        TelClient: data.TelClient || '',
                        tabList: (data.tabList || []).map(item => ({
                            reference: item.reference || '',
                            qte: item.qte || '',
                            NomMarch: item.NomMarch || '',
                            pu: item.pu || '',
                            montant: item.montant || ''
                        })),
                        tabListVersement: (data.tabListVersement || []).map(item => ({
                            TransactionDate: item.TransactionDate,
                            Montant_Avance: item.Montant_Avance,
                        })),
                        montantTotal: data.montantTotal || '',
                        montantVerse: data.montantVerse || '',
                        montantRestant: data.montantRestant || '',
                        tva: data.tva || '',
                        remise: data.remise || '',
                        Valtva: data.Valtva || '0',
                        Valremise: data.Valremise || '0',
                        OrderDateTicket: data.OrderDateTicket
                    };

                    //return;

                    //Boutique
                    document.getElementById('ticketTitle').textContent = invoiceData.Denomination;
                    document.getElementById('ticketAdresse').textContent = invoiceData.Adresse;
                    document.getElementById('ticketEmail').textContent = "";
                    document.getElementById('ticketNinea').textContent = invoiceData.ninea;
                    document.getElementById('ticketRegComm').textContent = invoiceData.RegCommerce;
                    if (invoiceData.Phone2 == "" || invoiceData.Phone2 == null) {
                        document.getElementById('ticketPhone').textContent = invoiceData.Phone;
                    } else {
                        document.getElementById('ticketPhone').textContent = invoiceData.Phone + "/" + invoiceData.Phone2;
                    }
                    // Remplir le template avec les données
                    document.getElementById('ticketNumber').textContent = invoiceData.OrderNumber;
                    //document.getElementById('ticketDate').textContent = formatTicketDate(invoiceData.OrderDate);
                    document.getElementById('ticketDate').textContent = invoiceData.OrderDateTicket;
                    document.getElementById('ticketClient').textContent = invoiceData.NomClient;

                    // Générer la liste des articles dans le template caché
                    const itemsList = document.getElementById('ticketItemsList');
                    itemsList.innerHTML = '';

                    invoiceData.tabList.forEach(item => {
                        const itemDiv = document.createElement('div');
                        itemDiv.style.marginBottom = '5px';

                        // Nom de l'article
                        const nameDiv = document.createElement('div');
                        nameDiv.textContent = item.NomMarch;
                        nameDiv.style.fontSize = '11px';
                        nameDiv.style.fontWeight = 'bold';

                        // Quantité et prix
                        const qtyPriceDiv = document.createElement('div');
                        qtyPriceDiv.innerHTML = `${formatValeurMilier(item.qte)} x ${formatValeurMilier(item.pu)} = <strong>${formatValeurMilier(item.montant)} </strong>`;
                        qtyPriceDiv.style.textAlign = 'right';
                        qtyPriceDiv.style.fontSize = '10px';

                        itemDiv.appendChild(nameDiv);
                        itemDiv.appendChild(qtyPriceDiv);
                        itemsList.appendChild(itemDiv);
                    });

                    // Calculer les totaux
                    const subTotal = parseInt(invoiceData.montantTotal) - parseInt(invoiceData.tva) + parseInt(invoiceData.remise);
                    //TVA
                    const taxRate = invoiceData.tva > 0 ? Math.round((parseFloat(invoiceData.tva).toFixed(2) / subTotal) * 100) : 0;
                    //Remise
                    const remiseRate = invoiceData.remise > 0 ? Math.round((parseFloat(invoiceData.remise).toFixed(2) / subTotal) * 100) : 0;

                    var valRemise = $("#remiseTaux").val();
                    var valTaux = $("#taux").val();
                    if (valRemise.trim() == '') {
                        valRemise = 0;
                    }
                    if (valTaux.trim() == '') {
                        valTaux = 0;
                    }
                    document.getElementById('ticketRemiseTaux').textContent = 'Remise (' + formatValeurMilier(invoiceData.Valremise) + '%) : ' + formatValeurMilier(invoiceData.remise) + ' ';
                    document.getElementById('ticketTauxTax').textContent = 'TVA (' + formatValeurMilier(invoiceData.Valtva) + '%) : ' + formatValeurMilier(invoiceData.tva) + ' ';

                    document.getElementById('ticketSubtotal').textContent = formatValeurMilier(subTotal) + ' ';
                    //document.getElementById('ticketTax').textContent = formatCurrencyTicket(invoiceData.tva) + ' ';
                    //document.getElementById('ticketRemise_').textContent = formatCurrencyTicket(invoiceData.remise) + ' ';
                    document.getElementById('ticketTotal').textContent = formatValeurMilier(invoiceData.montantTotal) + ' ';
                    if (invoiceData.montantRestant == "0" || invoiceData.montantRestant == "0.00") {
                        document.getElementById('ticketMontantPayeReste').style.display = "none";
                    } else {
                        document.getElementById('ticketMontantPayeReste').style.display = "block";
                    }
                    document.getElementById('subMontantPayeTicket').textContent = formatValeurMilier(invoiceData.montantVerse) + ' ';
                    document.getElementById('subMontantRestantPayeTicket').textContent = formatValeurMilier(invoiceData.montantRestant) + ' ';

                    // Date et heure actuelles
                    const now = new Date();
                    document.getElementById('currentDateTimeticket').textContent = invoiceData.OrderDateTicket;
                    //document.getElementById('currentDateTime').textContent = now.toLocaleDateString('fr-FR') + ' ' + now.toLocaleTimeString('fr-FR');

                    // Copier le contenu du template vers l'affichage du modal
                    const ticketTemplate = document.getElementById('ticketTemplate');
                    const ticketDisplay = document.getElementById('ticketDisplay');

                    ticketDisplay.innerHTML = ticketTemplate.innerHTML;

                    // Mettre à jour le numéro de ticket dans le modal
                    document.getElementById('modalTicketNumber').textContent = invoiceData.OrderNumber;

                    // Afficher le modal
                    document.getElementById('ticketModal').style.display = 'block';
                }
            },
            error: function () {
                alert('Error while saving');
            }
        });
    }
}
var Save = function () {
    var isAllValid = true;
    var objData = {};
    var listOfAffect = [];
    var tva = document.getElementById("montantTaxe").textContent.replace(/\s/g, '');
    var remise = document.getElementById("montantRemise").textContent.replace(/\s/g, '');
    var montantTotal = document.getElementById("totalAmount").textContent.replace(/\s/g, '');
    var poidsTotal = document.getElementById("totalWeight").textContent.replace(/\s/g, '');
    var memo = $("#memo").val();
    var client = $("#client").val();
    var montantVerse = $("#montantVerse").val().replace(/\s/g, '');
    var montantRestant = $("#montantRestant").val().replace(/\s/g, '');
    if ($("#taux").val() > 100) {
        isAllValid = false;
        $("#taux").siblings('span.erreur').html('limited to 100%').css('display', 'block');
    }
    if ($("#remiseTaux").val() > 100) {
        isAllValid = false;
        $("#remiseTaux").siblings('span.erreur').html('limited to 100%').css('display', 'block');
    }
    if ($('#productTable tbody tr').length === 0) {
        isAllValid = false;
        let orderItemError;

        if (translator.getCurrentLanguage() === 'fr') {
            orderItemError = 'Au moins un article est requis.';
        } else if (translator.getCurrentLanguage() === 'en') {
            orderItemError = 'At least 1 order item required.';
        } else {
            orderItemError = 'مطلوب طلب عنصر واحد على الأقل.';
        }
        document.getElementById('orderItemError').textContent = orderItemError;
    } else {
        document.getElementById('orderItemError').textContent = "";
    }
    if (client != "0") {
        if (parseValeur(montantVerse) > parseValeur(montantTotal)) {
            isAllValid = false;
            $("#montantVerse").siblings('span.erreur').html('must not exceed total amount').css('display', 'block');
        }
    }
    if (isAllValid) {
        $("#productTable tbody tr").each(function () {
            var $row = $(this);
            var OrderDetailAffect = {};

            OrderDetailAffect.code = $row.find('td:eq(0)').text().trim();
            OrderDetailAffect.qte = $row.find("td:eq(3) input").val();
            OrderDetailAffect.pu = $row.find("td:eq(4) input").val();
            OrderDetailAffect.montant = $row.find('td:eq(5)').text().trim().replace(/\s/g, '');
            OrderDetailAffect.stock = $row.find('td:eq(6)').text().trim().replace(/\s/g, '');
            listOfAffect.push(OrderDetailAffect);
        });

        objData.OrderId = $("#orderID").val();
        objData.OrderNumber = $("#OrderNumber").val();
        objData.Valtva = $("#taux").val();
        objData.Valremise = $("#remiseTaux").val();
        objData.tva = tva;
        objData.remise = remise;
        objData.montantTotal = montantTotal;
        objData.montantVerse = montantVerse;
        objData.montantRestant = montantRestant;
        objData.poidsTotal = poidsTotal;
        objData.client = client;
        objData.memo = memo;
        objData.tabList = listOfAffect;
        document.getElementById('Enregistrer').disabled = true;
        document.getElementById('ticketCaisseAdd').disabled = true;
        document.getElementById('Save').disabled = true;
        if (ticket_Fact == false) {  //format A4
            document.getElementById('Enregistrer').textContent = "Traitement In progress...";
        } else {  //format ticket
            document.getElementById('ticketCaisseAdd').textContent = "Traitement In progress...";
        }
        var Linkurl = "";
        if ($("#orderID").val().trim() == '') {
            Linkurl = '/CRUD/ajout_vente';
        } else {
            Linkurl = '/CRUD/editionFacture';
        }
        $.ajax({
            async: true,
            type: 'POST',
            dataType: 'JSON',
            contentType: 'application/json; charset=utf-8',
            data: JSON.stringify(objData),
            url: Linkurl,
            success: function (data) {
                document.getElementById('Datedebut').value = `${yyyy}-01-01`;
                document.getElementById('DateFin').value = `${yyyy}-12-31`;
                GetDataVente();
                GetProduit();
                displayProducts();
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                var message = "";
                if ($("#orderID").val().trim() == '') {
                    message = "Facture ajoutée avec succès";
                } else {
                    message = "Facture modifiée avec succès";
                }
                $(".result_Param").html('<font style="color:#ce8500">' + message + '</font>');
                setTimeout(function () {
                    document.getElementById('Enregistrer').disabled = false;
                    document.getElementById('ticketCaisseAdd').disabled = false;
                    document.getElementById('Save').disabled = false;
                    $('.alert_Param').addClass("hide").removeClass("show");
                    reset();
                }, 2500);
            },
            error: function () {
                alert('Error while saving');
            }
        });
    }
}
function resetFacture() {
    reset();
    document.getElementById('resetFacture').style.visibility = "hidden";
}
function reset() {
    $("#messageStruct").html('');
    document.getElementById('tva').checked = false;
    document.getElementById('remise').checked = false;
    $('.input_focus').val('');
    $("#client").val("0").trigger('change');
    document.getElementById('montantTaxe').textContent = "0";
    document.getElementById('montantRemise').textContent = "0";
    document.getElementById('totalWeight').textContent = "0";
    document.getElementById('totalAmount').textContent = "0";
    document.getElementById('totalAmountTop').textContent = "0";
    document.getElementById('orderItemError').textContent = "";

    document.getElementById('ticketCaisseAdd').textContent = "Cash Receipt";
    document.getElementById('Enregistrer').textContent = "Facture";

    document.getElementById('titreFact').textContent = "";
    $("#taux").val('');
    $("#remiseTaux").val('');
    $("#memo").val('');
    $("#barcode").val('');
    $("#orderID").val('');
    $("#OrderNumber").val('');
    $("#titreFact").val('');
    document.getElementById('Datedebut').value = `${yyyy}-01-01`;
    document.getElementById('DateFin').value = `${yyyy}-12-31`;
    $("#productTable tbody").empty();

}
// Données des produits (simulation de 250 produits)
const products = [];
const categories = ['alimentaire', 'electronique', 'vetement', 'maison'];
const categoryNames = {
    'alimentaire': ['Riz', 'Huile', 'Sucre', 'Thé', 'Café', 'Pain', 'Lait', 'Œufs'],
    'electronique': ['Smartphone', 'Écouteurs', 'Chargeur', 'Câble USB', 'Batterie', 'Haut-parleur'],
    'vetement': ['T-shirt', 'Pantalon', 'Robe', 'Chemise', 'Chaussures', 'Casquette'],
    'maison': ['Détergent', 'Savon', 'Brosse', 'Seau', 'Serviette', 'Coussin']
};

// Génération des produits
for (let i = 1; i <= 250; i++) {
    const category = categories[Math.floor(Math.random() * categories.length)];
    const names = categoryNames[category];
    const name = names[Math.floor(Math.random() * names.length)];

    products.push({
        id: i,
        name: `${name} ${i}`,
        reference: `REF${String(i).padStart(4, '0')}`,
        price: Math.floor(Math.random() * 50000) + 1000,
        category: category,
        stock: Math.floor(Math.random() * 100) + 1
    });
}
let produits = [];
let cart = [];
const productsPerPage = 30;
let filteredProducts = [];
let currentPage = 1;
// Affichage des produits
function displayProducts() {
    $.ajax({
        url: '/CRUD/Getproduit',
        method: 'GET',
        dataType: 'json',
        success: function (data) {
            if (!Array.isArray(data)) {
                console.warn('Unexpected data format', data);
                return;
            }
            // Normaliser un minimum et stocker
            produits = data.map(p => ({
                idProd: p.idProd,
                nom: p.nom || '',
                reference: p.reference || '',
                codebar: p.codebar || '',
                prix: Number(p.prix || 0),
                stock: Number(p.stock || 0),
                poids: Number(p.poids || 0)
            }));
            filteredProducts = [...produits];
            renderProducts();       // première vue
        },
        error: function (xhr, status, error) {
            console.error('Error retrieving products :', error);
        }
    });
}
function splitNameTwoLines(name, firstLineMax = 45) {
    if (!name) return { line1: "", line2: "" };
    const n = String(name);
    if (n.length <= firstLineMax) return { line1: n, line2: "" };
    let idx = n.lastIndexOf(" ", firstLineMax);
    // si pas d'espace "propre", on coupe en dur
    if (idx === -1 || idx < Math.floor(firstLineMax * 0.6)) idx = firstLineMax;
    return { line1: n.slice(0, idx), line2: n.slice(idx).trim() };
}

// --- 2) Rendu depuis filteredProducts (jamais directement depuis AJAX)
function renderProducts() {
    const startIndex = (currentPage - 1) * productsPerPage;
    const endIndex = startIndex + productsPerPage;
    const currentItems = filteredProducts.slice(startIndex, endIndex);

    const productGrid = document.getElementById('productGrid');
    productGrid.innerHTML = '';

    currentItems.forEach(prod => {
        const isSelected = (window.cart || []).find(item => item.idProd === prod.idProd);
        const { line1, line2 } = splitNameTwoLines(prod.nom, 45);

        const col = document.createElement('div');
        col.className = 'col-md-3 col-sm-4 col-6';
        /*col.innerHTML = `
        <button class="btn btn-sm product-btn w-100 text-start ${isSelected ? 'selected' : ''}" 
                onclick="selectProduct(${prod.idProd})"
                title="${prod.nom}"
                data-id="${prod.idProd}"
                data-name="${prod.codebar || prod.reference || prod.idProd}"
                data-libelle="${prod.nom}"
                data-barcode="${prod.codebar}"
                data-qte="1"
                data-pu="${prod.prix}"
                data-stock="${prod.stock}"
                data-reference="${prod.reference}"
                data-poids="${prod.poids}">
            <div class="product-name">
                ${line1}${line2 ? `<br>${line2}` : ``}
            </div>
            <div>
                <div class="product-price">${Number(prod.prix).toLocaleString()} F</div>
                <small class="text-success">Stock: ${prod.stock}</small>
            </div>
        </button>
    `;*/
        col.innerHTML = `
        <button class="btn product-btn w-100 ${isSelected ? 'selected' : ''}" 
                onclick="selectProduct(${prod.idProd})"
                title="${prod.nom}"
                data-id="${prod.idProd}"
                data-name="${prod.idProd}"
                data-libelle="${prod.nom}"
                data-barcode="${prod.codebar}"
                data-qte="1"
                data-pu="${prod.prix}"
                data-stock="${prod.stock}"
                data-reference="${prod.reference}"
                data-poids="${prod.poids}">
            <div class="product-name-full">
                ${line1}${line2 ? `<br>${line2}` : ``}
            </div>
            <div class="product-name">
                ${line1}${line2 ? `<br>${line2}` : ``}
            </div>
        </button>
    `;
        productGrid.appendChild(col);
    });


    updatePaginationInfo(filteredProducts.length);
    createPagination(); // reconstruit la pagination selon filteredProducts
}
// --- 3) Pagination basée sur filteredProducts
function createPagination() {
    const totalPages = Math.ceil(filteredProducts.length / productsPerPage) || 1;
    const pagination = document.getElementById('pagination');
    pagination.innerHTML = '';

    // Prev
    const prevLi = document.createElement('li');
    prevLi.className = `page-item ${currentPage === 1 ? 'disabled' : ''}`;
    prevLi.innerHTML = `<a class="page-link" href="#" onclick="changePage(${currentPage - 1}); return false;">‹</a>`;
    pagination.appendChild(prevLi);

    // Fenêtre de pages
    const startPage = Math.max(1, currentPage - 2);
    const endPage = Math.min(totalPages, currentPage + 2);

    for (let i = startPage; i <= endPage; i++) {
        const li = document.createElement('li');
        li.className = `page-item ${i === currentPage ? 'active' : ''}`;
        li.innerHTML = `<a class="page-link" href="#" onclick="changePage(${i}); return false;">${i}</a>`;
        pagination.appendChild(li);
    }

    // Next
    const nextLi = document.createElement('li');
    nextLi.className = `page-item ${currentPage === totalPages ? 'disabled' : ''}`;
    nextLi.innerHTML = `<a class="page-link" href="#" onclick="changePage(${currentPage + 1}); return false;">›</a>`;
    pagination.appendChild(nextLi);
}
// --- 4) Compteur affiché
function updatePaginationInfo(totalCount) {
    const startProduct = filteredProducts.length === 0 ? 0 : (currentPage - 1) * productsPerPage + 1;
    const endProduct = Math.min(currentPage * productsPerPage, totalCount);
    document.getElementById('startProduct').textContent = startProduct;
    document.getElementById('endProduct').textContent = endProduct;
    document.getElementById('totalProducts').textContent = totalCount;
}
// --- 5) Recherche sur 'nom' / 'reference' / 'codebar'
document.getElementById('searchInput').addEventListener('input', function (e) {
    const s = (e.target.value || '').toLowerCase();
    filteredProducts = produits.filter(p =>
        (p.nom || '').toLowerCase().includes(s) ||
        (p.reference || '').toLowerCase().includes(s) ||
        (p.codebar || '').toLowerCase().includes(s)
    );
    currentPage = 1;
    renderProducts();
});
function changePage(page) {
    const totalPages = Math.ceil(filteredProducts.length / productsPerPage) || 1;
    currentPage = Math.min(Math.max(1, page), totalPages);
    renderProducts();
}

// Sélection d'un produit
function selectProduct(productId) {
    document.getElementById('orderItemError').textContent = "";
    const btn = document.querySelector(`button[data-id="${productId}"]`);
    if (!btn) {
        console.warn('Product button not found for id', productId);
        return;
    }

    const productData = {
        // addOrUpdateRow utilise .name pour identifier la ligne existante
        name: btn.dataset.name || btn.dataset.barcode || btn.dataset.reference || btn.dataset.id,
        libelle: btn.dataset.libelle || '',
        reference: btn.dataset.reference || '',
        qte: btn.dataset.qte || '1',
        pu: btn.dataset.pu || '0',
        stock: btn.dataset.stock || '0',
        poids: btn.dataset.poids || '0'
    };

    addOrUpdateRow(productData);

    // Optionnel : marquer visuellement le produit comme sélectionné
    btn.classList.add('selected');
}
// Mise à jour des boutons produits
function updateProductButtons() {
    const buttons = document.querySelectorAll('.product-btn');
    buttons.forEach(button => {
        const productId = parseInt(button.dataset.productId);
        const isSelected = cart.find(item => item.id === productId);
        button.classList.toggle('selected', !!isSelected);
    });
}
function updateCart() {
    const cartBody = document.getElementById('cartBody');

    if (cart.length === 0) {
        /*cartBody.innerHTML = `
                    <tr>
                        <td colspan="9" class="text-center text-muted py-4">
                            <i class="fas fa-shopping-cart fa-2x mb-2"></i><br>
                            Aucun article sélectionné
                        </td>
                    </tr>
                `;*/
    } else {
        cartBody.innerHTML = cart.map(item => `
                    <tr>
                        <td style="font-size:16px" width="8%" hidden>${item.name}</td>
                        <td style="font-size:16px">
                            ${item.libelle}
                            ${item.stock <= 10 && item.stock > 0
                ? '<br><small class="small-text">⚠️ Low stock</small>'
                : item.stock === 0
                    ? '<br><small class="small-text">❌ Out of stock</small>'
                    : ''
            }
                        </td>
                        <td style="font-size:16px">${item.reference}</td>
                        <td style="font-size:16px" width="8%">
                            <input style="text-align:right" type="text" class="input_focus qte" value="${formatValeur(item.qte)}" />
                        </td>
                        <td style="font-size:16px" width="8%">
                            <input style="text-align:right" type="text" class="input_focus pu" value="${formatValeur(item.pu)}" />
                        </td>
                        <td style="font-size:16px;text-align:right;width:8%;" class="montant">${formatValeur(item.montant)}</td>
                        <td style="font-size:16px;text-align:right;width:8%;">${formatValeur(item.stock)}</td>
                        <td width="2%" style="text-align:center">
                            <button class="btn btn-danger btn-sm removeBtn">-</button>
                        </td>
                        <td hidden>${item.poids}</td>
                    </tr>
                `).join('');
        updateTotals();
    }

}


function changePage(page) {
    const totalPages = Math.ceil(filteredProducts.length / productsPerPage);
    if (page >= 1 && page <= totalPages) {
        currentPage = page;
        displayProducts();
        createPagination();
    }
}


// Filtres de catégorie
document.querySelectorAll('.category-filter').forEach(btn => {
    btn.addEventListener('click', function () {
        document.querySelectorAll('.category-filter').forEach(b => b.classList.remove('active'));
        this.classList.add('active');

        const category = this.dataset.category;
        if (category === 'all') {
            filteredProducts = [...products];
        } else {
            filteredProducts = products.filter(product => product.category === category);
        }

        currentPage = 1;
        displayProducts();
        createPagination();
    });
});
function formatDateFr() {
    const now = new Date();
    const jours = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
    const mois = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    return `${jours[now.getDay()]} ${now.getDate()} ${mois[now.getMonth()]} ${now.getFullYear()} ${now.getHours()}h${now.getMinutes().toString().padStart(2, '0')}`;
}
// Affichage de l'heure
function updateTimeEN() {
    const now = new Date();
    const dayIndex = now.getDay();
    const monthIndex = now.getMonth();
    const dayOfMonth = String(now.getDate()).padStart(2, "0");
    const year = now.getFullYear();

    const lang = translator.getCurrentLanguage() || 'fr';

    // Jours
    const daysEN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const daysFR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
    const daysAR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

    // Mois
    const monthsEN = ['January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'];
    const monthsFR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
        'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    const monthsAR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
        'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

    let dayName, monthName, timeStr;

    if (lang === 'en') {
        dayName = daysEN[dayIndex];
        monthName = monthsEN[monthIndex];
        timeStr = now.toLocaleTimeString('en-US');
    } else if (lang === 'ar') {
        dayName = daysAR[dayIndex];
        monthName = monthsAR[monthIndex];
        // u-nu-latn => chiffres latins, enlève-le si tu veux les chiffres arabes
        timeStr = now.toLocaleTimeString('ar-EG-u-nu-latn', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    } else { // fr par défaut
        dayName = daysFR[dayIndex];
        monthName = monthsFR[monthIndex];
        timeStr = now.toLocaleTimeString('fr-FR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    }

    const periode = `${dayName} ${dayOfMonth} ${monthName} ${year} ` +
        `<i class="fas fa-clock me-2"></i>${timeStr}`;

    // Texte à côté de la date/heure
    let label;
    if (lang === 'fr') {
        label = 'Comment vous allez';
    } else if (lang === 'en') {
        label = 'How are you';
    } else {
        label = 'التسمية مطلوبة';
    }

    $("#currentDateTime").html(`${periode}`);
}



setInterval(updateTimeEN, 1000);
updateTimeEN();
//document.getElementById("currentDateTime").textContent = formatDateFr();

// 🔢 Parse la valeur selon le type
//function parseValeur(val) {
//    let v = parseFloat(val.toString().replace(",", "."));
//    return isNaN(v) ? 0 : (typeValeur === "int" ? Math.floor(v) : v);
//}


// Initialisation
displayProducts();
createPagination();
updateCart();
function parseValeur(val) {
    if (val == null || val === "") return 0;
    try {
        let v = val.toString().trim().replace(/\s/g, '').replace(',', '.');
        return parseFloat(v) || 0;
    } catch (e) {
        return 0;
    }
}


// 🔁 Formate la valeur selon le type et la précision
function formatValeur(val) {
    let v = parseValeur(val);
    return typeValeur === "int" ? v.toString() : v.toFixed(tailleValeur);
}
//separaeur de milier
function formatValeurMilier(val) {
    let v = parseValeur(val);

    if (isNaN(v)) return "0";

    const options = {
        minimumFractionDigits: typeValeur === "int" ? 0 : tailleValeur,
        maximumFractionDigits: typeValeur === "int" ? 0 : tailleValeur
    };

    return v.toLocaleString('fr-FR', options).replace(',', '.');

}
function formatNombreAvecEspaces(value) {
    if (!value) return "";
    value = value.replace(/\s/g, '').replace(',', '.');

    const [entier, decimal] = value.split('.');
    const entierFormate = entier.replace(/\B(?=(\d{3})+(?!\d))/g, " ");

    return decimal !== undefined ? `${entierFormate}.${decimal}` : entierFormate;
}
//// 🔧 Comportement spécifique selon typeValeur
//function filtrerInputFloat(input) {
//    input.addEventListener("keydown", limiterDecimalesKeydown);
//    input.addEventListener("keydown", limiterPartieEntiereKeydown);
//    input.addEventListener("keydown", bloquerAlphabets);
//    input.addEventListener("keydown", bloquerVirgule);
//    input.addEventListener("paste", limiterDecimalesPaste);
//    input.addEventListener("paste", bloquerVirguleColler);
//}

//function filtrerInputInt(input) {
//    input.addEventListener("keydown", (e) => {
//        const key = e.key;
//        if (!/^[0-9]$/.test(key) && !touchesAutorisees.includes(key)) {
//            e.preventDefault(); // ⛔ Bloque tout sauf chiffres et touches autorisées
//        }
//    });

//    input.addEventListener("paste", (e) => {
//        const paste = (e.clipboardData || window.clipboardData).getData('text');
//        if (!/^\d+$/.test(paste)) {
//            e.preventDefault(); // ⛔ Bloque les collages non numériques
//        }
//    });
//}
// 📌 Attache les événements avec validation

function formatNombreAvecEspaces(value) {
    const [entier, decimal] = value.split('.');
    const entierFormatte = entier.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return decimal !== undefined ? `${entierFormatte}.${decimal}` : entierFormatte;
}


function attacherEvenementsCellules(row) {
    const qteInput = row.querySelector(".qte");
    const puInput = row.querySelector(".pu");
    const remiseInput = document.getElementById("remiseTaux");
    const tvaInput = document.getElementById("taux");

    const champsAValider = [qteInput, puInput];

    const isMontantValide = (val) => {
        const regexFloat = /^\d{1,7}(\.\d{1,2})?$/;
        const regexInt = /^\d{1,7}$/;
        return typeValeur === "float" ? regexFloat.test(val) : regexInt.test(val);
    };

    const validerEtMettreAJour = () => {
        let erreur = false;

        row.querySelectorAll(".error-msg").forEach(el => el.remove());
        champsAValider.forEach(input => input.classList.remove("border-danger"));

        champsAValider.forEach(input => {
            const val = input.value.trim().replace(/\s|\u00A0/g, '').replace(',', '.');
            input.value = val;

            if (val === "" || parseFloat(val) === 0) {
                erreur = true;
                input.classList.add("border-danger");
                updateTotals();
                return;
            }

            if (!isMontantValide(val)) {
                erreur = true;
                input.classList.add("border-danger");
            }
        });

        const champsTaux = [tvaInput, remiseInput];
        champsTaux.forEach(input => {
            const val = input.value.trim().replace(',', '.');
            input.value = val;

            if ((val !== "" && /^[0-9]+\.$/.test(val)) || (!isMontantValide(val) && val !== "")) {
                erreur = true;
                input.classList.add("border-danger");
            }
        });

        document.getElementById("Enregistrer").disabled = erreur;
        document.getElementById("ticketCaisseAdd").disabled = erreur;
        document.getElementById("Save").disabled = erreur;

        if (!erreur) updateTotals();
    };

    const touchesAutorisees = ["Backspace", "Tab", "ArrowLeft", "ArrowRight", "Delete", "Enter", "Escape"];

    const bloquerCaracteresInvalides = (e) => {
        const key = e.key;

        if (touchesAutorisees.includes(key)) return;

        if (typeValeur === "int" && !/^[0-9]$/.test(key)) {
            e.preventDefault();
        } else if (typeValeur === "float") {
            if (!/^[0-9.]$/.test(key)) {
                e.preventDefault();
            }
        }
    };

    const limiterDecimalesKeydown = (e) => {
        if (typeValeur !== "float" || touchesAutorisees.includes(e.key)) return;

        const input = e.target;
        const val = input.value;
        const key = e.key;

        const selectionStart = input.selectionStart;
        const selectionEnd = input.selectionEnd;
        const nextVal = val.substring(0, selectionStart) + key + val.substring(selectionEnd);
        const standardizedVal = nextVal.replace(',', '.');

        if ((standardizedVal.match(/[.,]/g) || []).length > 1) e.preventDefault();

        if (standardizedVal.includes(".")) {
            const [, decimals] = standardizedVal.split(".");
            if (decimals.length > tailleValeur) e.preventDefault();
        }
    };

    const limiterPartieEntiereKeydown = (e) => {
        if (touchesAutorisees.includes(e.key)) return;

        const input = e.target;
        const val = input.value;
        const key = e.key;

        const selectionStart = input.selectionStart;
        const selectionEnd = input.selectionEnd;
        const nextVal = val.substring(0, selectionStart) + key + val.substring(selectionEnd);
        const standardizedVal = nextVal.replace(',', '.');
        const [entier] = standardizedVal.split(".");
        const entierNettoye = entier.replace(/\D/g, '');

        if (entierNettoye.length > 7) e.preventDefault();
    };

    const remplacerVirguleParPoint = (e) => {
        const input = e.target;
        const oldValue = input.value;
        const oldPos = input.selectionStart;
        const newValue = oldValue.replace(/,/g, '.');

        if (newValue !== oldValue) {
            input.value = newValue;
            input.setSelectionRange(oldPos, oldPos);
        }
    };

    const formatterEnTempsReel = (e) => {
        const input = e.target;
        const oldPos = input.selectionStart;
        let raw = input.value;
        const isNegative = raw.startsWith("-");
        if (isNegative) raw = raw.slice(1);
        let cleaned = raw.replace(/\s/g, '').replace(',', '.');

        if (!/[.,]$/.test(cleaned)) {
            const formatted = formatNombreAvecEspaces(cleaned);
            input.value = isNegative ? `-${formatted}` : formatted;
            input.setSelectionRange(input.value.length, input.value.length);
        }
    };

    const filtrerPaste = (e) => {
        const paste = (e.clipboardData || window.clipboardData).getData('text');
        const standardized = paste.replace(',', '.');

        if (typeValeur === "int" && !/^\d+$/.test(standardized)) {
            e.preventDefault();
        }

        if (typeValeur === "float" && !/^\d{1,7}(\.\d{0,2})?$/.test(standardized)) {
            e.preventDefault();
        }
    };

    const filtrerRemiseEtTVAKeydown = (e) => {
        const input = e.target;
        const key = e.key;

        if (touchesAutorisees.includes(key)) return;
        if (!/[0-9.]/.test(key)) e.preventDefault();

        const val = input.value;
        const selectionStart = input.selectionStart;
        const selectionEnd = input.selectionEnd;
        const nextVal = val.substring(0, selectionStart) + key + val.substring(selectionEnd);
        const standardized = nextVal.replace(',', '.');

        if ((standardized.match(/\./g) || []).length > 1) {
            e.preventDefault();
            return;
        }

        const [entier, decimal] = standardized.split(".");

        if (entier && entier.length > 7) e.preventDefault();
        if (decimal && decimal.length > 2) e.preventDefault();
    };

    const filtrerRemiseEtTVAPaste = (e) => {
        const paste = (e.clipboardData || window.clipboardData).getData('text');
        const standardized = paste.replace(',', '.');

        if (!/^\d{1,7}(\.\d{1,2})?$/.test(standardized)) {
            e.preventDefault();
        }
    };

    const tousLesInputs = [qteInput, puInput, remiseInput, tvaInput];

    tousLesInputs.forEach(input => {
        input.addEventListener("keyup", remplacerVirguleParPoint);
        input.addEventListener("keyup", formatterEnTempsReel);
        input.addEventListener("keyup", validerEtMettreAJour);
        input.addEventListener("keydown", bloquerCaracteresInvalides);
        input.addEventListener("keydown", limiterDecimalesKeydown);
        input.addEventListener("keydown", limiterPartieEntiereKeydown);
        input.addEventListener("paste", filtrerPaste);
    });

    [remiseInput, tvaInput].forEach(input => {
        input.addEventListener("keydown", filtrerRemiseEtTVAKeydown);
        input.addEventListener("paste", filtrerRemiseEtTVAPaste);
    });
}


function addOrUpdateRow(productData) {
    const existingRow = [...tableBody.rows].find(row => row.dataset.name === productData.name);
    if (existingRow) {
        const qteInput = existingRow.querySelector(".qte");
        const ancienneQte = parseValeur(qteInput.value);
        const nouvelleQte = ancienneQte + parseValeur(productData.qte);
        qteInput.value = formatValeur(nouvelleQte);
    } else {
        const row = document.createElement("tr");
        row.dataset.name = productData.name;

        const montant = parseValeur(productData.qte) * parseValeur(productData.pu);

        row.innerHTML = `
            <td style="font-size:16px" width="8%" hidden>${productData.name}</td>
            <td style="font-size:16px">
                ${productData.libelle}
                ${productData.stock <= 10 && productData.stock > 0
                ? '<br><small class="small-text">⚠️ Low stock</small>'
                : productData.stock === 0
                    ? '<br><small class="small-text">❌ Out of stock</small>'
                    : ''
            }
            </td>
            <td style="font-size:16px">${productData.reference}</td>
            <td style="font-size:16px" width="8%">
                <input style="text-align:right" type="text" class="input_focus qte" value="${formatValeur(productData.qte)}" />
            </td>
            <td style="font-size:16px" width="8%">
                <input style="text-align:right" type="text" class="input_focus pu" value="${formatValeur(productData.pu)}" />
            </td>
            <td style="font-size:16px;text-align:right;width:8%;" class="montant">${formatValeur(montant)}</td>
            <td style="font-size:16px;text-align:right;width:8%;">${formatValeur(productData.stock)}</td>
            <td width="2%" style="text-align:center">
                <button class="btn btn-danger btn-sm removeBtn">-</button>
            </td>
            <td hidden>${productData.poids}</td>
        `;

        row.querySelector(".removeBtn").addEventListener("click", () => {
            row.remove();
            updateTotals();
        });

        attacherEvenementsCellules(row);
        tableBody.appendChild(row);
    }

    updateTotals();
}

function updateTotals() {
    let totalAmount = 0, totalQte = 0;

    tableBody.querySelectorAll("tr").forEach(row => {
        const qte = parseValeur(row.querySelector(".qte").value || "0");
        const pu = parseValeur(row.querySelector(".pu").value || "0");
        const montant = qte * pu;
        row.querySelector(".montant").textContent = formatValeurMilier(montant);
        totalAmount += montant;
        totalQte += qte;
    });

    document.getElementById("totalWeight").textContent = formatValeurMilier(totalQte);

    const remiseChecked = document.getElementById("remise").checked;
    const remiseInput = document.getElementById("remiseTaux");
    let montantRemiseVal = 0;
    let montantApresRemise = totalAmount;

    if (remiseChecked) {
        remiseInput.disabled = false;
        const remise = parseValeur(remiseInput.value) || 0;
        montantRemiseVal = (totalAmount * remise) / 100;
        montantApresRemise = totalAmount - montantRemiseVal;
    } else {
        remiseInput.disabled = true;
        remiseInput.value = '';
    }

    const tvaChecked = document.getElementById("tva").checked;
    const tvaInput = document.getElementById("taux");
    let montantTVAVal = 0;

    if (tvaChecked) {
        tvaInput.disabled = false;
        const taux = parseValeur(tvaInput.value) || 0;
        montantTVAVal = (montantApresRemise * taux) / 100;
    } else {
        tvaInput.disabled = true;
        tvaInput.value = '';
    }

    document.getElementById("montantRemise").textContent = formatValeurMilier(montantRemiseVal);
    document.getElementById("montantTaxe").textContent = formatValeurMilier(montantTVAVal);

    const finalAmount = montantApresRemise + montantTVAVal;
    document.getElementById("totalAmount").textContent = formatValeurMilier(finalAmount);
    document.getElementById("totalAmountTop").textContent = formatValeurMilier(finalAmount);
    calculerMontantRestant();
}



document.getElementById("formatValVente").addEventListener("change", function () {
    typeValeur = $(this).val(); // ou this.value si tu veux éviter jQuery
    reset();
});
document.getElementById("tva").addEventListener("change", updateTotals);
document.getElementById("remise").addEventListener("change", updateTotals);
document.getElementById("taux").addEventListener("input", updateTotals);
document.getElementById("remiseTaux").addEventListener("input", updateTotals);
// Et aussi lors des changements dans le tableau de produits

$("#productSelect,#client").select2();
$("#client").on("change", function () {
    const clientId = this.value;
    const montantFields = document.getElementById("clientMontantFields");
    const montantVerseInput = document.getElementById("montantVerse");
    const montantRestantInput = document.getElementById("montantRestant");

    if (clientId !== "0") {
        montantFields.style.display = "block";
        // Calcul du montant restant quand on change de client
        calculerMontantRestant();
    } else {
        montantFields.style.display = "none";
        montantVerseInput.value = "";
        montantRestantInput.value = "";
    }
})
function formatValeurRestant(valeur) {
    return valeur.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function isMontantValide(val) {
    if (val === '' || val === '0') return true; // autoriser vide ou 0

    if (val.includes(',')) return false;

    const regex = /^\d{1,7}(\.\d{1,2})?$/;
    return regex.test(val);
}

function calculerMontantRestant() {
    const montantTotal = parseFloat(document.getElementById("totalAmount").textContent.replace(/\s/g, '')) || 0;
    const input = document.getElementById("montantVerse");
    const val = input.value.trim();
    const erreurLabel = input.parentElement.querySelector(".erreur");

    let erreur = false;

    // Nettoyage de la virgule
    input.value = val.replace(/,/g, ".");

    if (!isMontantValide(input.value)) {
        erreur = true;
        erreurLabel.textContent = "Format invalide : max 7 chiffres avant, 2 après.";
    } else {
        const montantVerse = parseFloat(input.value) || 0;
        if (montantVerse > montantTotal) {
            erreur = true;
            $("#montantVerse").siblings('span.erreur').html('Payment cannot exceed the amount due.').css('display', 'block');
            //erreurLabel.textContent = "Payment cannot exceed the amount due.";
        } else {
            erreurLabel.textContent = "";
        }

        if (!erreur) {
            const restant = montantTotal - montantVerse;
            document.getElementById("montantRestant").value = formatValeurMilier(restant);
        } else {
            document.getElementById("montantRestant").value = "";
        }
    }

    document.getElementById("Enregistrer").disabled = erreur;
    document.getElementById("ticketCaisseAdd").disabled = erreur;
    document.getElementById("Save").disabled = erreur;
}

// Bloque la virgule, empêche plusieurs points, et limite à 2 décimales
//$("#montantVerse").on("input", function () {
//    let val = this.value.replace(/,/g, '.');

//    // Supprimer tous les points sauf le premier
//    const firstDotIndex = val.indexOf(".");
//    if (firstDotIndex !== -1) {
//        val = val.slice(0, firstDotIndex + 1) + val.slice(firstDotIndex + 1).replace(/\./g, '');
//    }

//    const parts = val.split(".");
//    parts[0] = parts[0].slice(0, 7); // max 7 chiffres avant virgule
//    if (parts[1]) parts[1] = parts[1].slice(0, 2); // max 2 après

//    this.value = parts.join(".");

//    calculerMontantRestant();
//});

$("#montantVerse").on("input", function () {
    let val = this.value;

    if (typeValeur === "float") {
        // Remplacer virgule par point
        val = val.replace(/,/g, '.');

        // Supprimer tous les points sauf le premier
        const firstDotIndex = val.indexOf(".");
        if (firstDotIndex !== -1) {
            val = val.slice(0, firstDotIndex + 1) + val.slice(firstDotIndex + 1).replace(/\./g, '');
        }

        const parts = val.split(".");
        parts[0] = parts[0].slice(0, 7); // max 7 chiffres avant virgule
        if (parts[1]) parts[1] = parts[1].slice(0, 2); // max 2 après

        this.value = parts.join(".");
    }
    else if (typeValeur === "int") {
        // Supprimer tout sauf chiffres (aucune lettre, point, virgule)
        val = val.replace(/\D/g, '').slice(0, 7); // 7 chiffres max
        this.value = val;
    }

    calculerMontantRestant();
});

// Empêche le collage de contenu invalide (virgule ou mauvais format)
$("#montantVerse").on("paste", function (e) {
    const pasted = (e.originalEvent || e).clipboardData.getData('text').replace(/,/g, '.');
    if (!isMontantValide(pasted)) e.preventDefault();
});

// Empêche la saisie de virgule et de plusieurs points au clavier
$("#montantVerse").on("keydown", function (e) {
    const key = e.key;

    // Bloquer virgule
    if (key === ',') {
        e.preventDefault();
        return;
    }

    // Autoriser : backspace, tab, delete, flèches, etc.
    if (
        key === "Backspace" || key === "Delete" || key === "Tab" ||
        key === "ArrowLeft" || key === "ArrowRight" || key === "Home" || key === "End"
    ) return;

    // Autoriser un seul point
    if (key === "." && this.value.includes(".")) {
        e.preventDefault();
        return;
    }

    // Bloquer tout sauf chiffres et un seul point
    if (!/[0-9.]/.test(key)) {
        e.preventDefault();
    }
});
$("#productSelect").on("change", function () {
    const selected = this.selectedOptions[0];
    if (!selected || !selected.value) return;

    const productData = {
        name: selected.value,
        libelle: selected.getAttribute("data-libelle"),
        reference: selected.getAttribute("data-reference"),
        qte: parseValeur(selected.getAttribute("data-qte")),
        pu: parseValeur(selected.getAttribute("data-pu")),
        stock: parseValeur(selected.getAttribute("data-stock")),
        poids: parseValeur(selected.getAttribute("data-poids"))
    };

    addOrUpdateRow(productData);
    $(this).val("").trigger("change"); // Réinitialise et met à jour l'affichage
});


barcodeInput.addEventListener("input", () => {
    const barcode = barcodeInput.value.trim();
    if (!barcode) return;
    const match = [...productSelect.options].find(opt => opt.getAttribute("data-barcode") === barcode);
    if (match) {
        const productData = {
            name: match.value,
            libelle: match.getAttribute("data-libelle"),
            reference: match.getAttribute("data-reference"),
            qte: parseValeur(match.getAttribute("data-qte")),
            pu: parseValeur(match.getAttribute("data-pu")),
            stock: parseValeur(match.getAttribute("data-stock")),
            poids: parseValeur(match.getAttribute("data-poids"))
        };
        addOrUpdateRow(productData);
        barcodeInput.value = "";
    }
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
    document.getElementById('barcode').value = barcode;
    if (!barcode) return;
    const match = [...productSelect.options].find(opt => opt.getAttribute("data-barcode") === barcode);
    if (match) {
        const productData = {
            name: match.value,
            libelle: match.getAttribute("data-libelle"),
            reference: match.getAttribute("data-reference"),
            qte: parseValeur(match.getAttribute("data-qte")),
            pu: parseValeur(match.getAttribute("data-pu")),
            stock: parseValeur(match.getAttribute("data-stock")),
            poids: parseValeur(match.getAttribute("data-poids"))
        };
        addOrUpdateRow(productData);
        barcodeInput.value = "";
    }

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
tauxInput.addEventListener("input", updateTotals);
remiseInput.addEventListener("input", updateTotals);
document.querySelectorAll('input[name="taxType"]').forEach(r => r.addEventListener("change", updateTotals));

function openConfirmModal(type) {
    switch (type) {
        case 'Marchandise':
            openModal('marchandiseModal');
            break;
        case 'Client':
            openModal('clientModal');
            break;
        case 'Vente':
            openModal('venteModal');
            break;
        default:
            console.log('Type non reconnu:', type);
    }
}
function openModal(modalId) {
    document.getElementById(modalId).style.display = 'block';
    document.body.style.overflow = 'hidden'; // Empêcher le défilement en arrière-plan
}
function closeModal(modalId) {
    document.getElementById(modalId).style.display = 'none';
    document.body.style.overflow = 'auto'; // Réactiver le défilement
    if (modalId == "venteModal") {
        document.getElementById('Datedebut').value = `${yyyy}-01-01`;
        document.getElementById('DateFin').value = `${yyyy}-12-31`;
        GetDataVente();
    }
}
function GetProduit() {
    var check = '';
    var checkSup = '';
    if (droitEdit == "0") {
        check = 'disabled';
    }
    if (droitSupp == "0") {
        checkSup = 'disabled';
    }
    $.ajax({
        url: '/CRUD/Getproduit',
        method: 'GET',
        dataType: 'json',
        success: function (data) {
            const $select = $('#productSelect');

            // 1. Remplir le select
            populateSelect($select, '-- Select a product --', data, 'idProd', 'nom');

            // 2. Ajouter les attributs data personnalisés
            if (Array.isArray(data)) {
                data.forEach((prod, index) => {
                    $select.find('option').eq(index + 1) // +1 pour ignorer l'option par défaut
                        .attr({
                            'data-libelle': prod.nom,
                            'data-barcode': prod.codebar,
                            'data-qte': 1,
                            'data-pu': prod.prix,
                            'data-stock': prod.stock,
                            'data-reference': prod.reference,
                            'data-poids': prod.poids,
                        });
                });

                // 3. Préparer les lignes du tableau
                const rows = data.map(item => `
                    <tr>
                        <td hidden>${item.idProd}</td>
                        <td>${item.codebar}</td>
                        <td>${item.reference}</td>
                        <td>${item.nom}</td>
                        <td hidden>${item.condition}</td>
                        <td style="text-align:right">${formatValeurMilier(item.prix)}</td>
                        <td style="text-align:right">${formatValeurMilier(item.poids)}</td>
                        <td style="text-align:right" hidden>${formatValeurMilier(item.stock)}</td>
                        <td style='text-align:center'>
                            <button ${check} class='buttonAct edit' onclick="openEditIframe(this)" id="EditProd" title="Edit"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>
                            <button ${checkSup} class='buttonAct sup' onclick="SupIframe(this)" id="SupProd" title="Delete"><i class="fa-solid fa-trash" style="color:#fff"></i></button>
                        </td>
                    </tr>
                `);

                // 4. Remplir le tableau
                populateTable('#productsTable', null, rows);
            } else {
                console.warn('Unexpected data format', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Error retrieving products :', error);
        }
    });
}
function GetDetailProd(code) {
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'JSON',
        contentType: 'application/json; charset=utf-8',
        data: {
            orderID: code,
        },
        url: '/CRUD/GetDetailProd',
        success: function (data) {
            if (Array.isArray(data)) {
                data.forEach(item => addOrUpdateRow(item));
            }
        }
    });
}
function filterTab() {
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
            $("#Datedebut").siblings('span.erreur').html('Invalid month (value between 1 and 12 expected).').css('display', 'block');
        } else if (day < 1 || day > 31) {
            isAllValid = false;
            $("#Datedebut").siblings('span.erreur').html('Invalid day (value between 1 and 31 expected)).').css('display', 'block');
        } else {
            const date = new Date(year, month - 1, day);
            if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
                if (month === 2 && day === 29) {
                    isAllValid = false;
                    $("#Datedebut").siblings('span.erreur').html(`The year ${year} is not a leap year.`).css('display', 'block');
                } else {
                    isAllValid = false;
                    $("#Datedebut").siblings('span.erreur').html(`${monthStr}/${year} does not have ${day} days.`).css('display', 'block');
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
            $("#DateFin").siblings('span.erreur').html('Invalid month (value between 1 and 12 expected).').css('display', 'block');
        } else if (day < 1 || day > 31) {
            isAllValid = false;
            $("#DateFin").siblings('span.erreur').html('Invalid day (value between 1 and 31 expected)).').css('display', 'block');
        } else {
            const date = new Date(year, month - 1, day);
            if (date.getFullYear() !== year || date.getMonth() !== (month - 1) || date.getDate() !== day) {
                if (month === 2 && day === 29) {
                    isAllValid = false;
                    $("#DateFin").siblings('span.erreur').html(`The year ${year} is not a leap year.`).css('display', 'block');
                } else {
                    isAllValid = false;
                    $("#DateFin").siblings('span.erreur').html(`${monthStr}/${year} does not have ${day} days.`).css('display', 'block');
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
                resultElement.textContent = 'The end date must be greater than or equal to the start date.';
            }
        }

    }
    if (isAllValid) {
        GetDataVente();
    }
}
function GetDataVente() {
    var date1 = $("#Datedebut").val();
    var date2 = $("#DateFin").val();
    var check = '';
    var checkSup = '';
    if (droitEdit == "0") {
        check = 'disabled';
    }
    if (droitSupp == "0") {
        checkSup = 'disabled';
    }
    $.ajax({
        url: '/CRUD/GetVente',
        method: 'GET',
        dataType: 'json',
        data: {
            debut: date1,
            fin: date2
        },
        success: function (data) {
            if (Array.isArray(data)) {
                const rowsImpaye = data
                    .filter(item => parseFloat(item.Montant_Restant) > 0)
                    .map(item => {
                        const montantVerse = parseFloat(item.Montant_verse);
                        const finalTotal = parseFloat(item.FinalTotal);

                        let etat = '';
                        let couleur = '';
                        if (montantVerse === 0) {
                            couleur = 'red';
                            if (translator.getCurrentLanguage() === 'fr') {
                                etat = 'IMPAYÉ';
                            } else if (translator.getCurrentLanguage() === 'en') {
                                etat = 'UNPAID';
                            } else {
                                etat = 'غير مدفوعة الأجر';
                            }
                        } else if (montantVerse < finalTotal) {
                            if (translator.getCurrentLanguage() === 'fr') {
                                etat = 'PARTIEL';
                            } else if (translator.getCurrentLanguage() === 'en') {
                                etat = 'PARTIAL';
                            } else {
                                etat = 'جزئي';
                            }
                            couleur = 'orange';
                        } else if (montantVerse === finalTotal) {
                            if (translator.getCurrentLanguage() === 'fr') {
                                etat = 'PAYÉ';
                            } else if (translator.getCurrentLanguage() === 'en') {
                                etat = 'PAID';
                            } else {
                                etat = 'مدفوع';
                            }
                            couleur = 'green';
                        }
                        var verser = "";
                        if (translator.getCurrentLanguage() === 'fr') {
                            verser = 'Verser';
                        } else if (translator.getCurrentLanguage() === 'en') {
                            verser = 'Pay';
                        } else {
                            verser = 'دفع المال';
                        }
                        return `
                            <tr>
                                <td hidden>${item.OrderId}</td>
                                <td>${item.OrderNumber}</td>
                                <td>${item.NomClient}</td>
                                <td style="text-align:center">${formatValeurMilier(item.FinalTotal)}</td>
                                <td style="text-align:center">${formatValeurMilier(item.Montant_Restant)}</td>
                                <td style="text-align:center">${formatValeurMilier(item.Montant_verse)}</td>
                                <td style="text-align:center">${item.OrderDateDetail}</td>
                                <td>${item.nom_completU}</td>
                                <td hidden>${item.memo}</td>
                                <td hidden>${item.tva}</td>
                                <td hidden>${item.remise}</td>
                                <td hidden>${item.poid}</td>
                                <td hidden>${item.idC}</td>
                                <td><span style="color:${couleur};font-weight:600">${etat}</span></td>
                                <td style='text-align:center;width:6%'>
                                    <button ${check} class='buttonAct edit' onclick="openEditVente(this)" id="EditProdVente">
                                        <i class="fa-solid fa-pencil" style="color:#fff"></i>
                                    </button>
                                    <button class='buttonAct edit' onclick="openPrintVente(this)" id="EditProdVente">
                                        <i class="fa-solid fa-print" style="color:#fff"></i>
                                    </button>
                                    <button class='buttonAct edit' onclick="openVerseVente(this)" id="VerserProdClient">
                                        💸${verser}
                                    </button>
                                </td>
                            </tr>
                        `;
                    });

                const rowsPaye = data
                    .filter(item => parseFloat(item.Montant_Restant) === 0)
                    .map(item => `
                        <tr>
                            <td hidden>${item.OrderId}</td>
                            <td>${item.OrderNumber}</td>
                            <td>${item.NomClient}</td>
                            <td style="text-align:center">${formatValeurMilier(item.FinalTotal)}</td>
                            <td hidden style="text-align:center">${formatValeurMilier(item.Montant_Restant)}</td>
                            <td hidden style="text-align:center">${formatValeurMilier(item.Montant_verse)}</td>
                            <td style="text-align:center">${item.OrderDateDetail}</td>
                            <td>${item.nom_completU}</td>
                            <td hidden>${item.memo}</td>
                            <td hidden>${item.tva}</td>
                            <td hidden>${item.remise}</td>
                            <td hidden>${item.poid}</td>
                            <td hidden>${item.idC}</td>
                            <td style="text-align:center;color:green;font-weight:bold">
                                    <button ${check} class='buttonAct edit' onclick="openEditVente(this)" id="EditProdVente" title="Edit Invoice ${item.OrderNumber}">
                                        <i class="fa-solid fa-pencil" style="color:#fff"></i>
                                    </button>
                                    <button class='buttonAct edit' onclick="openPrintVente(this)" id="EditProdVente" title="View Invoice N°${item.OrderNumber}">
                                        <i class="fa-solid fa-print" style="color:#fff"></i>
                                    </button>
                                    <button ${checkSup} class='buttonAct sup' onclick="openSupVente(this)" id="VerserProdClient" title="Delete Invoice N°${item.OrderNumber}">
                                        <i class="fa-solid fa-trash" style="color:#fff"></i>
                                    </button>
                            </td>
                        </tr>
                    `);

                populateTable('#tabImpaye', null, rowsImpaye);
                populateTable('#tabPaye', null, rowsPaye);
            } else {
                console.warn('Unexpected data format', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Error retrieving sales :', error);
        }
    });
}
function GetDetailVersement(id) {
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'JSON',
        contentType: 'application/json; charset=utf-8',
        data: {
            orderID: id,
        },
        url: '/CRUD/GetVersementFacture',
        success: function (data) {
            //Actvite
            data.activite.forEach(item => {
                document.getElementById('denomAct').textContent = item.Denomination;
                document.getElementById('phoneAct').textContent = item.Phone;
                document.getElementById('adresseAct').textContent = item.Adresse;
            })
            //Client
            data.client.forEach(item => {
                document.getElementById('nameClient').textContent = item.NomClient;
                document.getElementById('adresse_client').textContent = item.AdresseClient;
                document.getElementById('tel_client').textContent = item.TelClient;
                document.getElementById('mail_client').textContent = item.email;
            })
            //detail produit
            $("#tabDetailVente_v tbody").empty();
            data.detailVente.forEach(item => {
                var row = `
                            <tr>
                                 <td>${item.reference}</td>
                                 <td>${item.libelle}</td>
                                 <td style="text-align:right">${formatValeurMilier(item.qte)}</td>
                                 <td style="text-align:right">${formatValeurMilier(item.pu)}</td>
                                 <td style="text-align:right">${formatValeurMilier(item.Total)}</td>
                           </tr>
                            `;
                $("#tabDetailVente_v tbody").append(row);
            })
            //detail encaissement
            $("#tabDetailEncaisse tbody").empty();
            data.detailVersement.forEach(item => {
                var row = `
                            <tr>
                                 <td>${item.dateT}</td>
                                 <td style="text-align:right">${formatValeurMilier(item.transaction)}</td>
                           </tr>
                            `;
                $("#tabDetailEncaisse tbody").append(row);
            })
        }
    });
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
            const $select = $('#client');

            // 1. Remplir le select
            populateSelect($select, 'Customer Counter', data, 'id', 'nom');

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
                            <button ${check} class='buttonAct edit' onclick="openEditIframeClient(this)" id="EditProdClient" title="Edit"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>
                            <button ${checkSup} class='buttonAct sup' onclick="SupIframeClient(this)" id="SupProdClient" title="Delete"><i class="fa-solid fa-trash" style="color:#fff"></i></button>
                        </td>
                    </tr>
                `);

                // 3. Remplir le tableau
                populateTable('#clientsTable', null, rows);
            } else {
                console.warn('Unexpected data format', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Error retrieving clients :', error);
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
            lengthMenu: "Show _MENU_ entries",
            emptyTable: "No items found",
            info: "Display _START_ to _END_ of _TOTAL_ entries",
            loadingRecords: "Loading...",
            processing: "In progress...",
            search: '<i class="fa fa-search" aria-hidden="true"></i>',
            searchPlaceholder: "Search...",
            zeroRecords: "No matching items found",
            paginate: {
                first: "First",
                last: "Last",
                next: "Next",
                previous: "Previous"
            }
        }
    });
    $(selector).removeClass("dataTable");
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





// Variables globales
let currentInvoiceData = null;
let currentPDFBlob = null;

// Données d'exemple simulant le retour d'ajout_vente
const sampleInvoiceData = {
    OrderNumber: "FA-35102024-12",
    OrderId: "15140",
    OrderDate: "15/03/2025",
    Denomination: "Résidence Téranga Confort",
    Phone: "77 896 52 14",
    Phone2: "76 854 12 58",
    Adresse: "Thiès en Face Lycée Malick Sy",
    NomClient: "Mactar Diokané",
    TelClient: "78 254 89 45",
    AdresseClient: "Takhikaw, angle Mor Dakere",
    montantTotal: "632126",
    tva: "96426",
    remise: "0",
    poidsTotal: "120",
    memo: "Commande spéciale - Livraison urgente",
    tabList: [
        {
            code: "GR475184",
            qte: "17",
            pu: "1900",
            montant: "32300",
            NomMarch: "Hamburger Royal avec piment et dakhar"
        },
        {
            code: "FR897545",
            qte: "28",
            pu: "7800",
            montant: "218400",
            NomMarch: "Poulet grillé au four ak roof"
        },
        {
            code: "OR48746",
            qte: "75",
            pu: "3800",
            montant: "285000",
            NomMarch: "Chawarma Poulet braisé"
        }
    ]
};

// Fonction principale appelée après ajout_vente
function handleInvoiceSuccess(data) {
    currentInvoiceData = data;

    // Générer et télécharger le PDF
    generateInvoicePDF(data);
}

// Générer le PDF de la facture
function generateInvoicePDF(invoiceData) {
    //const data = invoiceData || sampleInvoiceData;
    const data = invoiceData;
    currentInvoiceData = data;

    // Remplir le template avec les données
    fillInvoiceTemplate(data);

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4');

    const invoiceElement = document.getElementById('invoiceTemplate');

    const isMobile = window.innerWidth < 768;
    // Adapter le style pour impression compacte
    invoiceElement.style.display = 'block';
    invoiceElement.style.transform = isMobile ? 'scale(0.65)' : 'scale(0.85)';
    invoiceElement.style.transformOrigin = 'top left';
    invoiceElement.style.width = isMobile ? '600px' : '850px'; // Réduire la largeur virtuelle
    setTimeout(() => {
        html2canvas(invoiceElement, {
            scale: isMobile ? 1 : 2,
            useCORS: true,
            allowTaint: true,
            backgroundColor: '#ffffff',
            logging: false,
            removeContainer: true
        }).then(canvas => {
            invoiceElement.style.display = 'none';
            invoiceElement.style.transform = '';
            invoiceElement.style.width = '';

            const imgData = canvas.toDataURL('image/png');
            const imgWidth = 180;
            const pageHeight = 380;
            const imgHeight = (canvas.height * imgWidth) / canvas.width;
            let heightLeft = imgHeight;
            let position = 10;

            pdf.addImage(imgData, 'PNG', 15, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;

            while (heightLeft >= 0) {
                position = heightLeft - imgHeight;
                pdf.addPage();
                pdf.addImage(imgData, 'PNG', 15, position, imgWidth, imgHeight);
                heightLeft -= pageHeight;
            }

            currentPDFBlob = pdf.output('blob');
            const fileName = `Facture_${data.OrderNumber}.pdf`;

            const link = document.createElement('a');
            link.href = URL.createObjectURL(currentPDFBlob);
            link.download = fileName;
            link.click();

            showPDFModal(currentPDFBlob, data.OrderNumber);
        }).catch(err => {
            alert("Error generating PDF: " + err.message);
        });
    }, 200);
}


// Remplir le template avec les données
function fillInvoiceTemplate(data) {
    // Informations de base
    if (data.logo == null || data.logo == "") {
        document.getElementById('invoiceLogo').style.display = "none";
    } else {
        document.getElementById('invoiceLogo').style.display = "block";
        $("#profilePic").attr("src", data.logo);
    }
    document.getElementById('invoiceNumber').textContent = data.OrderNumber;
    document.getElementById('invoiceDate').textContent = data.OrderDateTicket;
    document.getElementById('modalInvoiceNumber').textContent = data.OrderNumber;

    // Informations entreprise
    document.getElementById('companyName').textContent = data.Denomination;
    document.getElementById('companyDenomination').textContent = data.Denomination;
    document.getElementById('companyAddress').textContent = data.Adresse;
    document.getElementById('companyNinea').textContent = data.ninea;
    document.getElementById('companyRegCommerce').textContent = data.RegCommerce;
    document.getElementById('companyPhone').textContent = `${data.Phone} - ${data.Phone2}`;
    document.getElementById('companyEmail').textContent = '';

    // Informations client
    document.getElementById('clientName').textContent = data.NomClient || 'Customer Counter';
    document.getElementById('clientAddress').textContent = data.AdresseClient || 'Not specified';
    document.getElementById('clientPhone').textContent = data.TelClient || 'Not specified';
    document.getElementById('clientEmail').textContent = data.email || 'Not specified';

    // Articles
    const itemsContainer = document.getElementById('invoiceItems');
    itemsContainer.innerHTML = '';

    data.tabList.forEach(item => {
        const row = document.createElement('tr');
        row.innerHTML = `
                                <td>${item.reference}</td>
                                <td style='text-align:right'>${formatValeurMilier(item.qte)}</td>
                                <td>${item.NomMarch}</td>
                                <td style='text-align:right'>${formatValeurMilier(item.pu)}</td>
                                <td style='text-align:right'>${formatValeurMilier(item.montant)}</td>
                            `;
        itemsContainer.appendChild(row);
    });
    // Versement
    const itemsContainerVerse = document.getElementById('invoiceItemsDetailVerse');
    itemsContainerVerse.innerHTML = '';

    data.tabListVersement.forEach(item => {
        const row = document.createElement('tr');
        row.innerHTML = `
                                <td style="font-size:14px">${item.TransactionDate}</td>
                                <td style="font-size:14px;text-align:right">${formatValeurMilier(item.Montant_Avance)}</td>
                            `;
        itemsContainerVerse.appendChild(row);
    });

    // Totaux
    const subTotal = parseInt(data.montantTotal) - parseInt(data.tva) + parseInt(data.remise);
    //TVA
    const taxRate = data.tva > 0 ? Math.round((parseInt(data.tva) / subTotal) * 100) : 0;
    //Remise
    const remiseRate = data.remise > 0 ? Math.round((parseInt(data.remise) / subTotal) * 100) : 0;

    var valRemise = $("#remiseTaux").val();
    var valTaux = $("#taux").val();
    if (valRemise.trim() == '') {
        valRemise = 0;
    }
    if (valTaux.trim() == '') {
        valTaux = 0;
    }
    document.getElementById('subTotal').textContent = formatValeurMilier(subTotal);
    document.getElementById('taxRate').textContent = formatValeurMilier(data.Valtva);
    document.getElementById('taxRemise').textContent = formatValeurMilier(data.Valremise);
    document.getElementById('taxAmount').textContent = formatValeurMilier(data.tva) + ' ';
    document.getElementById('RemiseAmount').textContent = formatValeurMilier(data.remise) + ' ';
    document.getElementById('finalTotal').textContent = formatValeurMilier(data.montantTotal) + ' ';

    if (data.montantRestant == "0" || data.montantRestant == "0.00") {
        document.getElementById('divMontantPaye').style.display = "none";
        document.getElementById('divMontantRestantPaye').style.display = "none";
    } else {
        document.getElementById('divMontantPaye').style.display = "block";
        document.getElementById('divMontantRestantPaye').style.display = "block";
    }
    document.getElementById('subMontantPaye').textContent = formatValeurMilier(data.montantVerse) + ' ';
    document.getElementById('subMontantRestantPaye').textContent = formatValeurMilier(data.montantRestant) + ' ';

    // Mémo
    document.getElementById('invoiceMemo').textContent = data.memo || 'Aucune observation';

    var depEl = document.getElementById('invoiceDepartement');
    var signerEl = document.getElementById('invoiceSignerName');
    var sigImgEl = document.getElementById('invoiceSignatureImg');
    var cachetImgEl = document.getElementById('invoiceCachetImg');
    if (depEl) { depEl.textContent = data.departement_facturation || ''; depEl.style.display = (data.departement_facturation ? 'block' : 'none'); }
    if (signerEl) { signerEl.textContent = data.nom_prenom_signataire || ''; signerEl.style.display = (data.nom_prenom_signataire ? 'block' : 'none'); }
    if (sigImgEl && data.signature_image) { sigImgEl.src = data.signature_image; sigImgEl.style.display = 'block'; } else if (sigImgEl) { sigImgEl.style.display = 'none'; }
    if (cachetImgEl && data.cachet_image) { cachetImgEl.src = data.cachet_image; cachetImgEl.style.display = 'block'; } else if (cachetImgEl) { cachetImgEl.style.display = 'none'; }

    // Mise à jour du sujet email
    document.getElementById('emailSubject').value = `Facture - ${data.OrderNumber}`;
}

// Afficher le modal PDF
function showPDFModal(pdfBlob, invoiceNumber) {
    const modal = document.getElementById('pdfModal');
    const iframe = document.getElementById('pdfIframe');

    // Créer l'URL du blob pour l'iframe
    const pdfUrl = URL.createObjectURL(pdfBlob);
    iframe.src = pdfUrl;

    modal.style.display = 'block';
}

// Fermer le modal PDF
function closePDFModal() {
    document.getElementById('pdfModal').style.display = 'none';
    const iframe = document.getElementById('pdfIframe');
    URL.revokeObjectURL(iframe.src);
    iframe.src = '';
}

// Imprimer le PDF
function printPDF() {
    const iframe = document.getElementById('pdfIframe');
    iframe.contentWindow.print();
}

// Télécharger le PDF
function downloadPDF() {
    if (currentPDFBlob && currentInvoiceData) {
        const fileName = `Facture_${currentInvoiceData.OrderNumber}.pdf`;
        const link = document.createElement('a');
        link.href = URL.createObjectURL(currentPDFBlob);
        link.download = fileName;
        link.click();
    }
}

// Ouvrir le modal email (pré-rempli comme demandé)
function openEmailModal() {
    if (currentInvoiceData && currentInvoiceData.email && currentInvoiceData.email !== 'Not specified' && currentInvoiceData.email !== 'Non spécifiée') {
        document.getElementById('recipientEmail').value = currentInvoiceData.email;
    }
    document.getElementById('emailModal').style.display = 'block';
}

// Ouvrir le modal WhatsApp (numéro personnalisé)
function openWhatsAppModal() {
    document.getElementById('whatsAppPhone').value = '';
    if (typeof buildPhoneCountrySelect === 'function') buildPhoneCountrySelect('whatsAppCountryCode', '+221');
    document.getElementById('whatsAppModal').style.display = 'block';
}

// Fermer le modal WhatsApp
function closeWhatsAppModal() {
    document.getElementById('whatsAppModal').style.display = 'none';
}

// Envoyer facture WhatsApp au client
function sendInvoiceWhatsAppClient() {
    if (!currentInvoiceData || !currentInvoiceData.OrderId) {
        alert('Aucune facture en cours.');
        return;
    }
    sendInvoiceWhatsAppByTarget('client');
}

// Envoyer facture WhatsApp au fournisseur
function sendInvoiceWhatsAppFournisseur() {
    if (!currentInvoiceData || !currentInvoiceData.OrderId) {
        alert('Aucune facture en cours.');
        return;
    }
    sendInvoiceWhatsAppByTarget('fournisseur');
}

// Envoyer facture WhatsApp (target: client | fournisseur | custom avec phone)
function sendInvoiceWhatsAppByTarget(target, phone) {
    const orderId = currentInvoiceData.OrderId;
    if (!orderId) {
        alert('OrderId manquant.');
        return;
    }
    $.ajax({
        url: (typeof window !== 'undefined' && window.whatsAppInvoiceUrl) ? window.whatsAppInvoiceUrl : '/CRUD/SendInvoiceWhatsAppManually',
        type: 'POST',
        contentType: 'application/x-www-form-urlencoded; charset=UTF-8',
        dataType: 'json',
        traditional: true,
        data: {
            orderId: orderId,
            phone: phone || '',
            target: target,
            isAchat: false
        },
        success: function (res) {
            if (res.success) {
                alert(res.message || 'Facture envoyée par WhatsApp.');
                if (target === 'custom') closeWhatsAppModal();
            } else {
                alert(res.message || 'Erreur lors de l\'envoi.');
            }
        },
        error: function (xhr, status, err) {
            let msg = 'Erreur réseau.';
            if (xhr && xhr.responseJSON && xhr.responseJSON.message) msg = xhr.responseJSON.message;
            else if (xhr && xhr.responseText) {
                try { var j = JSON.parse(xhr.responseText); if (j.message) msg = j.message; } catch (_) { }
            }
            if (xhr && xhr.status === 404) msg = 'Route introuvable. Vérifiez la configuration.';
            if (xhr && xhr.status === 500) msg = msg || 'Erreur serveur.';
            alert(msg);
        }
    });
}

// Fermer le modal email
function closeEmailModal() {
    document.getElementById('emailModal').style.display = 'none';
}

// Gestion du formulaire email
document.getElementById('emailForm').addEventListener('submit', function (e) {
    e.preventDefault();

    const recipientEmail = document.getElementById('recipientEmail').value;
    const subject = document.getElementById('emailSubject').value;
    const message = document.getElementById('emailMessage').value;

    sendInvoiceByEmail(recipientEmail, subject, message);
});

// Gestion du formulaire WhatsApp (numéro personnalisé)
var whatsAppFormEl = document.getElementById('whatsAppForm');
if (whatsAppFormEl) {
    whatsAppFormEl.addEventListener('submit', function (e) {
        e.preventDefault();
        const phone = typeof getFullPhone === 'function'
            ? getFullPhone('whatsAppCountryCode', 'whatsAppPhone')
            : (document.getElementById('whatsAppPhone').value || '').replace(/\D/g, '');
        if (!phone) {
            alert('Veuillez saisir un numéro de téléphone.');
            return;
        }
        sendInvoiceWhatsAppByTarget('custom', phone);
    });
}

// Envoyer la facture par email
function sendInvoiceByEmail(email, subject, message) {
    if (!currentPDFBlob || !currentInvoiceData) {
        alert('Aucune facture en cours.');
        return;
    }
    const reader = new FileReader();
    reader.onload = function () {
        const dataUrl = reader.result;
        const base64PDF = dataUrl.indexOf(',') >= 0 ? dataUrl.split(',')[1] : dataUrl;
        const filename = `Facture_${currentInvoiceData.OrderNumber}.pdf`;
        const url = (typeof window !== 'undefined' && window.sendInvoiceEmailUrl) ? window.sendInvoiceEmailUrl : '/CRUD/SendInvoiceEmail';

        $.ajax({
            url: url,
            type: 'POST',
            contentType: 'application/x-www-form-urlencoded; charset=UTF-8',
            dataType: 'json',
            traditional: true,
            data: {
                to: email,
                subject: subject || ('Facture - ' + currentInvoiceData.OrderNumber),
                message: message || 'Veuillez trouver ci-joint votre facture.',
                attachmentBase64: base64PDF,
                attachmentFilename: filename
            },
            success: function (res) {
                if (res.success) {
                    alert(res.message || 'Email envoyé avec succès.');
                    closeEmailModal();
                } else {
                    alert(res.message || 'Erreur lors de l\'envoi.');
                }
            },
            error: function (xhr, status, err) {
                let msg = 'Erreur réseau.';
                if (xhr && xhr.responseJSON && xhr.responseJSON.message) msg = xhr.responseJSON.message;
                else if (xhr && xhr.responseText) {
                    try { var j = JSON.parse(xhr.responseText); if (j.message) msg = j.message; } catch (_) { }
                }
                alert(msg);
            }
        });
    };
    reader.readAsDataURL(currentPDFBlob);
}

// Formatage de devise
function formatCurrency(amount) {
    return parseInt(amount).toLocaleString('fr-FR');
}

// Afficher les données d'exemple
function showSampleData() {
    const container = document.getElementById('sampleDataContainer');
    const pre = document.getElementById('sampleDataPre');

    pre.textContent = JSON.stringify(sampleInvoiceData, null, 2);
    container.style.display = container.style.display === 'none' ? 'block' : 'none';
}

// Fermer les modals en cliquant à l'extérieur
window.onclick = function (event) {
    const pdfModal = document.getElementById('pdfModal');
    const emailModal = document.getElementById('emailModal');
    const whatsAppModal = document.getElementById('whatsAppModal');

    if (event.target === pdfModal) {
        closePDFModal();
    }
    if (event.target === emailModal) {
        closeEmailModal();
    }
    if (whatsAppModal && event.target === whatsAppModal) {
        closeWhatsAppModal();
    }
}



///////////////////////////////////////////////////////////
///////////////////////////////////////////////////////////
///////////////////////Cash Receipt////////////////////
///////////////////////////////////////////////////////////
///////////////////////////////////////////////////////////
///////////////////////////////////////////////////////////


let currentPDFBlobTicket = null;

function formatCurrencyTicket(amount) {
    return new Intl.NumberFormat('fr-FR').format(amount);
}

function formatTicketDate(dateStr) {
    // Convertir "15 Mars 2025 17h35min" en "15/03/25 17:35"
    const months = {
        'Janvier': '01', 'Février': '02', 'Mars': '03', 'Avril': '04',
        'Mai': '05', 'Juin': '06', 'Juillet': '07', 'Août': '08',
        'Septembre': '09', 'Octobre': '10', 'Novembre': '11', 'Décembre': '12'
    };

    const parts = dateStr.split(' ');
    const day = parts[0];
    const month = months[parts[1]] || '03';
    const year = parts[2].slice(-2);
    const time = parts[3].replace('h', ':').replace('min', '');

    return `${day}/${month}/${year} ${time}`;
}

function generateTicket() {
    ticket_Fact = true;  //Pour Enregistrer format Cash Receipt
    Enregistrer();
}

function createTicketHTML() {
    const ticketElement = document.getElementById('ticketTemplate');

    return `
                <!DOCTYPE html>
                <html lang="fr">
                <head>
                    <meta charset="UTF-8">
                    <meta name="viewport" content="width=device-width, initial-scale=1.0">
                    <title>Cash Receipt - ${invoiceData.OrderNumber}</title>
                    <style>
                        body {
                            font-family: 'Courier New', monospace;
                            margin: 0;
                            padding: 20px;
                            background: white;
                            display: flex;
                            justify-content: center;
                            align-items: flex-start;
                            min-height: 100vh;
                        }
                        .ticket {
                            width: 80mm;
                            background: white;
                            font-size: 12px;
                            line-height: 1.4;
                            padding: 10px;
                            border: 2px dashed #ccc;
                            box-shadow: 0 4px 8px rgba(0,0,0,0.1);
                        }
                        .ticket-header {
                            text-align: center;
                            border-bottom: 1px dashed #000;
                            padding-bottom: 10px;
                            margin-bottom: 10px;
                        }
                        .ticket-title {
                            font-size: 16px;
                            font-weight: bold;
                            margin-bottom: 5px;
                        }
                        .ticket-subtitle {
                            font-size: 14px;
                            margin-bottom: 5px;
                        }
                        .ticket-info {
                            font-size: 10px;
                            margin-bottom: 2px;
                        }
                        .ticket-section {
                            margin: 10px 0;
                            padding: 5px 0;
                        }
                        .ticket-items {
                            border-top: 1px dashed #000;
                            border-bottom: 1px dashed #000;
                            padding: 10px 0;
                        }
                        .totals {
                            margin-top: 10px;
                            border-top: 1px dashed #000;
                            padding-top: 10px;
                        }
                        .total-row {
                            display: flex;
                            justify-content: space-between;
                            margin-bottom: 3px;
                        }
                        .total-final {
                            font-weight: bold;
                            font-size: 14px;
                            border-top: 1px solid #000;
                            padding-top: 5px;
                            margin-top: 5px;
                        }
                        .ticket-footer {
                            text-align: center;
                            margin-top: 15px;
                            padding-top: 10px;
                            border-top: 1px dashed #000;
                            font-size: 10px;
                        }
                        @@media print {
                            body {
                                print-color-adjust: exact;
                                padding: 0;
                            }
                            .ticket {
                                box-shadow: none;
                                border: none;
                            }
                        }
                    </style>
                </head>
                <body>
                    ${ticketElement.outerHTML}
                </body>
                </html>
            `;
}

function downloadTicketPDF() {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', [80, 200]); // Format ticket 80mm de large

    const ticketDisplay = document.getElementById('ticketDisplay');

    html2canvas(ticketDisplay, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        width: ticketDisplay.offsetWidth,
        height: ticketDisplay.offsetHeight
    }).then(canvas => {
        const imgData = canvas.toDataURL('image/png');
        const imgWidth = 80;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;

        pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, imgHeight);

        // Sauvegarder le PDF en blob pour le partage WhatsApp
        currentPDFBlobTicket = pdf.output('blob');

        const fileName = `Ticket_${invoiceData.OrderNumber}.pdf`;
        pdf.save(fileName);
    });
}

function generatePDFForWhatsApp() {
    return new Promise((resolve, reject) => {
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF('p', 'mm', [80, 200]);
        const ticketDisplay = document.getElementById('ticketDisplay');

        html2canvas(ticketDisplay, {
            scale: 2,
            useCORS: true,
            allowTaint: true,
            backgroundColor: '#ffffff',
            width: ticketDisplay.offsetWidth,
            height: ticketDisplay.offsetHeight
        }).then(canvas => {
            const imgData = canvas.toDataURL('image/png');
            const imgWidth = 80;
            const imgHeight = (canvas.height * imgWidth) / canvas.width;

            pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, imgHeight);

            // Créer le blob du PDF
            const pdfBlob = pdf.output('blob');
            currentPDFBlobTicket = pdfBlob;
            resolve(pdfBlob);
        }).catch(error => {
            reject(error);
        });
    });
}

function shareOnWhatsApp() {
    console.log('Début du partage WhatsApp');

    try {
        // Test simple d'abord - juste ouvrir WhatsApp avec un message basique
        const simpleMessage = `🧾 Cash Receipt\n\n` +
            `📋 N°: ${invoiceData.OrderNumber}\n` +
            `📅 Date: ${invoiceData.OrderDateTicket}\n` +
            `👤 Customer: ${invoiceData.NomClient}\n` +
            `💰 Amount: ${formatValeurMilier(invoiceData.montantTotal)} \n\n` +
            `🏪 ${invoiceData.Denomination}\n` +
            `📍 ${invoiceData.Adresse}\n` +
            `📞 ${invoiceData.Phone}\n\n` +
            `Thank you for your trust ! 🙏`;

        console.log('Message créé:', simpleMessage.substring(0, 100) + '...');

        // Ouvrir WhatsApp directement
        openWhatsAppSimple(simpleMessage);

        // Générer et télécharger le PDF en parallèle
        setTimeout(() => {
            generateAndDownloadPDF();
        }, 500);

        // Afficher les instructions
        setTimeout(() => {
            showSimpleInstructions();
        }, 1000);

    } catch (error) {
        console.error('Error in shareOnWhatsApp:', error);
        alert('Error while sharing. Please try again..');
    }
}

function openWhatsAppSimple(message) {
    console.log('Opening WhatsApp...');

    try {
        const encodedMessage = encodeURIComponent(message);
        console.log('Encoded message, length:', encodedMessage.length);

        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        console.log('Est mobile:', isMobile);

        let whatsappUrl;

        if (isMobile) {
            whatsappUrl = `whatsapp://send?text=${encodedMessage}`;
        } else {
            whatsappUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;
        }

        console.log('URL WhatsApp:', whatsappUrl.substring(0, 100) + '...');

        // Ouvrir WhatsApp
        window.open(whatsappUrl, '_blank');
        console.log('WhatsApp ouvert');

    } catch (error) {
        console.error('Erreur ouverture WhatsApp:', error);

        // Fallback ultime
        try {
            const fallbackUrl = `https://web.whatsapp.com/send?text=${encodeURIComponent('🧾 Cash Receipt - ' + invoiceData.OrderNumber)}`;
            window.open(fallbackUrl, '_blank');
        } catch (fallbackError) {
            console.error('Erreur fallback:', fallbackError);
            alert('Unable to open WhatsApp. Please check if WhatsApp is installed..');
        }
    }
}

function generateAndDownloadPDF() {
    console.log('PDF generation...');

    try {
        const { jsPDF } = window.jspdf;
        const pdf = new jsPDF('p', 'mm', [80, 200]);
        const ticketDisplay = document.getElementById('ticketDisplay');

        if (!ticketDisplay) {
            console.error('ticketDisplay non trouvé');
            return;
        }

        html2canvas(ticketDisplay, {
            scale: 2,
            useCORS: true,
            allowTaint: true,
            backgroundColor: '#ffffff'
        }).then(canvas => {
            console.log('Canvas créé');

            const imgData = canvas.toDataURL('image/png');
            const imgWidth = 80;
            const imgHeight = (canvas.height * imgWidth) / canvas.width;

            pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, imgHeight);

            const fileName = `Ticket_${invoiceData.OrderNumber}.pdf`;
            pdf.save(fileName);

            console.log('Downloaded PDF:', fileName);

        }).catch(error => {
            console.error('PDF generation error:', error);
        });

    } catch (error) {
        console.error('Erreur dans generateAndDownloadPDF:', error);
    }
}

function showSimpleInstructions() {
    console.log('Affichage des instructions');

    try {
        const instructionsDiv = document.createElement('div');
        instructionsDiv.style.cssText = `
                    position: fixed;
                    top: 20px;
                    right: 20px;
                    background: #25D366;
                    color: white;
                    padding: 20px;
                    border-radius: 10px;
                    max-width: 350px;
                    z-index: 10000;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                    font-family: Arial, sans-serif;
                    font-size: 14px;
                `;

        instructionsDiv.innerHTML = `
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                        <strong>📱 WhatsApp - Instructions</strong>
                        <button onclick="this.parentElement.parentElement.remove()" style="background: none; border: none; color: white; font-size: 20px; cursor: pointer; line-height: 1;">×</button>
                    </div>
                    <div style="line-height: 1.6;">
                        ✅ <strong>WhatsApp opened with the message</strong><br>
                        ✅ <strong>PDF téléchargé automatiquement</strong><br><br>

                        <strong>In WhatsApp:</strong><br>
                        1️⃣ Select your contact<br>
                        2️⃣ The message is pre-filled<br>
                        3️⃣ Click 📎 (paperclip)<br>
                        4️⃣ Select "Document"<br>
                        5️⃣ Choose the downloaded PDF<br>
                        6️⃣ Send! 🚀
                    </div>
                `;

        document.body.appendChild(instructionsDiv);

        // Supprimer après 10 secondes
        setTimeout(() => {
            if (instructionsDiv.parentElement) {
                instructionsDiv.remove();
            }
        }, 10000);

        console.log('Instructions affichées');

    } catch (error) {
        console.error('Erreur affichage instructions:', error);
    }
}

function convertPDFToBase64(pdfBlob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = function () {
            // Récupérer seulement la partie base64 (sans le préfixe data:application/pdf;base64,)
            const base64String = reader.result.split(',')[1];
            resolve(base64String);
        };
        reader.onerror = function (error) {
            reject(error);
        };
        reader.readAsDataURL(pdfBlob);
    });
}

function createWhatsAppMessageWithPDF(base64Data) {
    // Diviser le base64 en chunks pour éviter les URLs trop longues
    const chunkSize = 2000; // Taille raisonnable pour WhatsApp
    const chunks = [];

    for (let i = 0; i < base64Data.length; i += chunkSize) {
        chunks.push(base64Data.substr(i, chunkSize));
    }

    let message = `🧾 *Cash Receipt*\n\n` +
        `📋 N°: ${invoiceData.OrderNumber}\n` +
        `📅 Date: ${invoiceData.OrderDateTicket}\n` +
        `👤 Customer: ${invoiceData.NomClient}\n` +
        `💰 Amount: ${formatValeurMilier(invoiceData.montantTotal)} \n\n` +
        `🏪 *${invoiceData.Denomination}*\n` +
        `📍 ${invoiceData.Adresse}\n` +
        `📞 ${invoiceData.Phone}\n\n` +
        `📎 *PDF FILE INCLUDED* (${chunks.length} partie${chunks.length > 1 ? 's' : ''})\n\n`;

    // Ajouter les instructions de récupération
    message += `🔧 *HOW TO RECOVER THE PDF:*\n` +
        `1️⃣ Copy the entire code below\n` +
        `2️⃣ Go to: https://base64topdf.com\n` +
        `3️⃣ Paste the code and download the PDF\n\n` +
        `📋 *BASE64 CODE:*\n` +
        `--- BEGINNING OF FILE ---\n`;

    // Ajouter le code base64
    message += base64Data;

    message += `\n--- END OF FILE ---\n\n`;
    message += `💡 *File name:* Ticket_${invoiceData.OrderNumber}.pdf\n`;
    message += `🙏 Thank you for your trust!`;

    return message;
}

function fallbackToDownload(pdfBlob) {
    // Télécharger le PDF automatiquement
    downloadPDFBlob(pdfBlob);

    // Créer le message WhatsApp simple
    const message = createSimpleWhatsAppMessage();

    // Ouvrir WhatsApp selon la plateforme
    openWhatsApp(message);

    // Afficher les instructions classiques
    showWhatsAppGuide();
}

function createSimpleWhatsAppMessage() {
    return `🧾 *Cash Receipt*\n\n` +
        `📋 N°: ${invoiceData.OrderNumber}\n` +
        `📅 Date: ${invoiceData.OrderDateTicket}\n` +
        `👤 Customer: ${invoiceData.NomClient}\n` +
        `💰 Amount: ${formatValeurMilier(invoiceData.montantTotal)} \n\n` +
        `🏪 *${invoiceData.Denomination}*\n` +
        `📍 ${invoiceData.Adresse}\n` +
        `📞 ${invoiceData.Phone}\n\n` +
        `📎 PDF file downloaded separately\n` +
        `🙏 Thank you for your trust !`;
}

function showBase64Instructions() {
    const instructionsDiv = document.createElement('div');
    instructionsDiv.style.cssText = `
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: white;
                border: 3px solid #25D366;
                border-radius: 15px;
                padding: 25px;
                max-width: 500px;
                max-height: 80vh;
                overflow-y: auto;
                z-index: 10001;
                box-shadow: 0 8px 25px rgba(0,0,0,0.3);
                font-family: Arial, sans-serif;
            `;

    instructionsDiv.innerHTML = `
                <div style="color: #25D366; font-size: 24px; margin-bottom: 15px; text-align: center;">
                    📱 WhatsApp + PDF
                </div>
                <h3 style="margin: 0 0 15px 0; color: #333; text-align: center;">Embedded PDF file !</h3>

                <div style="background: #f8f9fa; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
                    <h4 style="margin: 0 0 10px 0; color: #25D366;">✅ What will happen:</h4>
                    <div style="font-size: 14px; line-height: 1.6; color: #555;">
                    • The WhatsApp message contains the Base64-encoded PDF<br>
                    • The recipient can retrieve the full PDF file<br>
                    • No separate upload required
                    </div>
                </div>

                <div style="background: #e8f5e8; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
                    <h4 style="margin: 0 0 10px 0; color: #28a745;">📋 Recipient instructions:</h4>
                    <div style="font-size: 13px; line-height: 1.6; color: #333;">
                        1️⃣ <strong>Copy the Base64 code</strong> from the message<br>
                        2️⃣ <strong>Go to:</strong> <code style="background: white; padding: 2px 4px; border-radius: 3px;">https://base64topdf.com</code><br>
                        3️⃣ <strong>Paste the code</strong> into the text box<br>
                        4️⃣ <strong>Click "Convert"</strong> and download the PDF<br>
                        5️⃣ <strong>The file will be:</strong> Ticket_${invoiceData.OrderNumber}.pdf
                        </div>
                    </div>

                <div style="background: #fff3cd; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
                    <h4 style="margin: 0 0 10px 0; color: #856404;">💡 Sites alternatifs :</h4>
                    <div style="font-size: 12px; line-height: 1.4; color: #856404;">
                        • <code>https://base64.guru/converter/decode/pdf</code><br>
                        • <code>https://www.base64decode.org</code><br>
                        • <code>https://codebeautify.org/base64-to-pdf-converter</code>
                    </div>
                </div>

                <div style="text-align: center;">
                    <button onclick="this.parentElement.remove(); document.querySelector('.base64-overlay').remove();" style="
                        background: #25D366;
                        color: white;
                        border: none;
                        padding: 12px 25px;
                        border-radius: 8px;
                        cursor: pointer;
                        font-size: 14px;
                        font-weight: bold;
                        margin-right: 10px;
                    ">Okay understood !</button>

                    <button onclick="fallbackToDownload(currentPDFBlobTicket); this.parentElement.parentElement.remove(); document.querySelector('.base64-overlay').remove();" style="
                        background: #6c757d;
                        color: white;
                        border: none;
                        padding: 12px 25px;
                        border-radius: 8px;
                        cursor: pointer;
                        font-size: 14px;
                    ">Classic method</button>
                </div>
            `;

    // Ajouter un overlay
    const overlay = document.createElement('div');
    overlay.className = 'base64-overlay';
    overlay.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0,0,0,0.7);
                z-index: 10000;
            `;

    overlay.onclick = (e) => {
        if (e.target === overlay) {
            document.body.removeChild(overlay);
            document.body.removeChild(instructionsDiv);
        }
    };

    document.body.appendChild(overlay);
    document.body.appendChild(instructionsDiv);

    // Fermer automatiquement après 30 secondes
    setTimeout(() => {
        if (instructionsDiv.parentElement) {
            document.body.removeChild(overlay);
            document.body.removeChild(instructionsDiv);
        }
    }, 30000);
}

function openWhatsApp(message) {
    // Vérifier la taille du message pour éviter les URL trop longues
    const maxUrlLength = 8000; // Limite de sécurité pour les URLs
    const encodedMessage = encodeURIComponent(message);

    if (encodedMessage.length > maxUrlLength) {
        // Message trop long, utiliser la méthode fallback
        console.log('Message trop long pour URL, utilisation du fallback');
        showLongMessageError();
        return;
    }

    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    let whatsappUrl;

    if (isMobile) {
        // Essayer l'application mobile d'abord
        const isAndroid = /Android/i.test(navigator.userAgent);
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);

        if (isAndroid) {
            whatsappUrl = `whatsapp://send?text=${encodedMessage}`;
        } else if (isIOS) {
            whatsappUrl = `whatsapp://send?text=${encodedMessage}`;
        } else {
            whatsappUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;
        }
    } else {
        // Desktop - utiliser WhatsApp Web
        whatsappUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;
    }

    // Ouvrir WhatsApp
    const newWindow = window.open(whatsappUrl, '_blank');

    // Vérifier si la fenêtre s'est ouverte
    if (!newWindow || newWindow.closed || typeof newWindow.closed == 'undefined') {
        // Si bloqué, essayer WhatsApp Web comme fallback
        setTimeout(() => {
            const fallbackUrl = `https://web.whatsapp.com/send?text=${encodedMessage}`;
            if (fallbackUrl.length <= maxUrlLength) {
                window.open(fallbackUrl, '_blank');
            } else {
                showLongMessageError();
            }
        }, 1000);
    }
}

function showLongMessageError() {
    alert('The PDF file is too large to be sent directly via WhatsApp.\nUsing the classic uploading method.');

    // Fallback vers la méthode classique
    generatePDFForWhatsApp().then(pdfBlob => {
        fallbackToDownload(pdfBlob);
    });
}

// Fonctions de test et debug
function testWhatsAppButton() {
    console.log('Test du bouton WhatsApp');
    console.log('invoiceData:', invoiceData);

    const message = 'Test message WhatsApp 📱';
    const url = `https://web.whatsapp.com/send?text=${encodeURIComponent(message)}`;

    console.log('URL de test:', url);
    window.open(url, '_blank');
}

// Ajouter un event listener direct sur le bouton pour être sûr
document.addEventListener('DOMContentLoaded', function () {
    console.log('DOM chargé');

    setTimeout(() => {
        const whatsappBtn = document.querySelector('button[onclick="shareOnWhatsApp()"]');
        if (whatsappBtn) {
            console.log('Bouton WhatsApp trouvé');

            // Ajouter un event listener supplémentaire
            whatsappBtn.addEventListener('click', function (e) {
                console.log('Clic sur bouton WhatsApp détecté');
                e.preventDefault();
                shareOnWhatsApp();
            });
        } else {
            console.log('Bouton WhatsApp non trouvé');
        }
    }, 1000);
});

function showWhatsAppGuide() {
    const guideDiv = document.createElement('div');
    guideDiv.style.cssText = `
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: white;
                border: 3px solid #25D366;
                border-radius: 15px;
                padding: 25px;
                max-width: 400px;
                z-index: 10001;
                box-shadow: 0 8px 25px rgba(0,0,0,0.3);
                font-family: Arial, sans-serif;
                text-align: center;
            `;

    guideDiv.innerHTML = `
                <div style="color: #25D366; font-size: 24px; margin-bottom: 15px;">
                    📱 WhatsApp
                </div>
                <h3 style="margin: 0 0 15px 0; color: #333;">Partage In progress...</h3>
                <div style="text-align: left; line-height: 1.6; color: #555; font-size: 14px;">
                    ✅ <strong>PDF automatically downloaded</strong><br><br>

                    📝 <strong>In WhatsApp:</strong><br>
                    1️⃣ Select your contact<br>
                    2️⃣ The message is ready<br>
                    3️⃣ Click 📎 (paperclip)<br>
                    4️⃣ Select "Document"<br>
                    5️⃣ Choose the downloaded PDF<br>
                    6️⃣ Send! 🚀
                </div>
                <button onclick="this.parentElement.remove()" style="
                    background: #25D366;
                    color: white;
                    border: none;
                    padding: 10px 20px;
                    border-radius: 8px;
                    cursor: pointer;
                    margin-top: 20px;
                    font-size: 14px;
                    font-weight: bold;
                ">Okay understood !</button>
            `;

    // Ajouter un overlay
    const overlay = document.createElement('div');
    overlay.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0,0,0,0.5);
                z-index: 10000;
            `;

    overlay.onclick = () => {
        document.body.removeChild(overlay);
        document.body.removeChild(guideDiv);
    };

    document.body.appendChild(overlay);
    document.body.appendChild(guideDiv);

    // Fermer automatiquement après 10 secondes
    setTimeout(() => {
        if (guideDiv.parentElement) {
            document.body.removeChild(overlay);
            document.body.removeChild(guideDiv);
        }
    }, 10000);
}

function shareOnDesktop() {
    // Cette fonction n'est plus utilisée - tout passe par shareOnWhatsApp()
    shareOnWhatsApp();
}

function downloadPDFBlob(pdfBlob) {
    const fileName = `Ticket_${invoiceData.OrderNumber}.pdf`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(pdfBlob);
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
}

function fallbackToWhatsAppWeb(message) {
    // Cette fonction n'est plus utilisée - tout passe par shareOnWhatsApp()
    shareOnWhatsApp();
}

function showWhatsAppInstructions() {
    // Cette fonction n'est plus utilisée - remplacée par showWhatsAppGuide()
    showWhatsAppGuide();
}

function printTicketFromModal() {
    const ticketDisplay = document.getElementById('ticketDisplay');
    const printContent = ticketDisplay.outerHTML;

    const printWindow = window.open('', '_blank', 'width=400,height=600');
    printWindow.document.write(`
                <html>
                <head>
                    <title>Cash Receipt - ${invoiceData.OrderNumber}</title>
                    <style>
                        body {
                            font-family: 'Courier New', monospace;
                            margin: 0;
                            padding: 20px;
                            display: flex;
                            justify-content: center;
                            background: white;
                        }
                        .ticket-display {
                            width: 80mm;
                            font-size: 12px;
                            line-height: 1.4;
                            border: 2px dashed #333;
                            padding: 15px;
                            background: white;
                        }
                        .ticket-header { text-align: center; border-bottom: 1px dashed #000; padding-bottom: 10px; margin-bottom: 10px; }
                        .ticket-title { font-size: 16px; font-weight: bold; margin-bottom: 5px; }
                        .ticket-subtitle { font-size: 14px; margin-bottom: 5px; }
                        .ticket-info { font-size: 10px; margin-bottom: 2px; }
                        .ticket-section { margin: 10px 0; padding: 5px 0; }
                        .ticket-items { border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 10px 0; }
                        .totals { margin-top: 10px; border-top: 1px dashed #000; padding-top: 10px; }
                        .total-row { display: flex; justify-content: space-between; margin-bottom: 3px; }
                        .total-final { font-weight: bold; font-size: 14px; border-top: 1px solid #000; padding-top: 5px; margin-top: 5px; }
                        .ticket-footer { text-align: center; margin-top: 15px; padding-top: 10px; border-top: 1px dashed #000; font-size: 10px; }
                        @@media print {
                            body {
                                print-color-adjust: exact;
                                padding: 0;
                            }
                            .ticket-display {
                                border: none;
                                box-shadow: none;
                            }
                        }
                    </style>
                </head>
                <body>
                    ${printContent}
                </body>
                </html>
            `);

    printWindow.document.close();

    // Attendre que le contenu soit chargé avant d'imprimer
    setTimeout(() => {
        printWindow.focus();
        printWindow.print();
        printWindow.close();
    }, 500);
}

function closeTicketModal() {
    ticket_Fact = false;
    const modal = document.getElementById('ticketModal');
    modal.style.display = 'none';
}

// Fermer le modal en cliquant en dehors
window.onclick = function (event) {
    const modal = document.getElementById('ticketModal');
    if (event.target == modal) {
        closeTicketModal();
    }
}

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
        },
        error: function () {
            alert("Erreur lors du Loading des données");
        }
    });
}

function afficherDetails(activites) {
    const detail = activites[0];
    if (!detail) return;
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
}
