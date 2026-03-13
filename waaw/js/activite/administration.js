var userID = null;
$(".input_focus").keyup(function () {
    $(this).siblings('span.erreur').hide();
})
$(".input_focus").change(function () {
    $(this).siblings('span.erreur').hide();
})
$('#fermerPart').click(function () {
    reset();
    document.getElementById('fullscreen_popup').style.display = "none";
})
var addPartenaire = "partenaire";
document.getElementById('titleAddPart').textContent = "Ajout Partenaire";
$("#superviseur-home-tab").click(function () {
    addPartenaire = "superviseur";
    document.getElementById('titleAddPart').textContent = "Ajout Superviseur";
})
$("#pills-partenaire-tab").click(function () {
    addPartenaire = "partenaire";
    document.getElementById('titleAddPart').textContent = "Ajout Partenaire";
})
$("#vendeur-profile-tab").click(function () {
    addPartenaire = "vendeur";
    document.getElementById('titleAddPart').textContent = "Ajout Vendeur";
})
listBoutique();
$('.selectChoix').select2();
var role = $("#roleUS").val();
var activite = null;
var ligneActive = null;
var user = null;

const today = new Date();

const mois = today.getMonth() + 1;  // ⚠️ getMonth() retourne 0 pour janvier, donc +1
const annee = today.getFullYear();
function isMonthInputSupported() {
    const input = document.createElement("input");
    input.setAttribute("type", "month");
    const notASupportedType = input.type === "text";
    return !notASupportedType;
}

window.addEventListener("DOMContentLoaded", function () {
    if (!isMonthInputSupported()) {
        const fallback = document.getElementById("moisAnnee");
        fallback.type = "text";
        fallback.placeholder = "MM/YYYY";
        fallback.pattern = "(0[1-9]|1[0-2])/\\d{4}";
    }
});
window.addEventListener("DOMContentLoaded", function () {
    const input = document.getElementById("moisAnnee");
    const now = new Date();
    const mois = String(now.getMonth() + 1).padStart(2, "0");
    const annee = now.getFullYear();
    input.value = `${annee}-${mois}`;
});
switch (role) {
    case "4":
        user = $("#idAUtUS").val();
        chargerGainMensuel(user, mois, annee);
        GetPartenaire(user);
        break;
    case "6":
        GetDataCommercial($("#idAUtUS").val());
        chargerGainMensuel($("#idAUtUS").val(), mois, annee);
        GetVendeur();
        break;
    case "5":
        GetSuperviseur();
        GetVendeur();
        GetPartenaire(user);
        chargerGainMensuel($("#idAUtUS").val(), mois, annee);
        break;
}
$("#listCommercial").change(function () {
    GetPartenaire($(this).val());
})
var nbreDaj = 0;
var montantRenew = document.getElementById('montantRenew');
formatChiffreInputAvecSepMilier(montantRenew);
function calculerDureeDepuisMontant(valeurAvecEspaces) {
    let montant = parseFloat(valeurAvecEspaces.replace(/\s/g, ''));
    if (!isNaN(montant)) {
        let jours = Math.floor((montant * 30) / 5000);
        nbreDaj = jours;
        document.getElementById("dureeRenew").textContent = jours + " jours";
    } else {
        document.getElementById("dureeRenew").textContent = "";
    }
}
var confirmRenewPart = function () {
    const id = $('#RenewPartId').val();
    var isAllValid = true;
    if ($("#montantRenew").val().trim() == '' || $("#montantRenew").val() == 0) {
        isAllValid = false;
        $("#montantRenew").siblings('span.erreur').html('champ obligatoire').css('display', 'block');
    }
    if (isAllValid) {
        document.getElementById('ouiRenewPart').disabled = true;
        document.getElementById('nonSupPart').disabled = true;
        $.ajax({
            url: '/CRUD/RenouvelBoutik',
            method: 'POST',
            data: {
                idAct: id,
                duree: nbreDaj
            },
            success: function (data) {
                document.getElementById('ouiRenewPart').disabled = false;
                document.getElementById('nonSupPart').disabled = false;
                if (data.success == true) {
                    $('.alert_Param').removeClass("hide").addClass("show showAlert");
                    $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                    listBoutique();
                    setTimeout(function () {
                        fermerRenewPartIframe();
                        $("#montantRenew").siblings('span.erreur').css('display', 'none');
                        $('.input_focus').val('');
                        $('.alert_Param').addClass("hide").removeClass("show");
                    }, 2500);
                }
            },
            error: function () {
                alert("Erreur lors de la suppression");
            }
        });
    }
}
$("#montantRenew").keyup(function () {
    calculerDureeDepuisMontant(this.value);
})
const togglePassword = document.querySelector('#toggle_password');
const password = document.querySelector('#password_responsable');
const confirm_password = document.querySelector('#confirm_password_responsable');
togglePassword.addEventListener('click', function (e) {
    const type = password.getAttribute('type') === 'password' ? 'text' : 'password';
    password.setAttribute('type', type);
    confirm_password.setAttribute('type', type);
    this.classList.toggle('fa-eye-slash');
});
var AddPartenaire = function () {
    document.getElementById('fullscreen_popup').style.display = "block";
}
function filterGain() {
    const valeur = document.getElementById("moisAnnee").value;
    const [anneeCh, moisCh] = valeur.split("-");
    user = $("#idAUtUS").val();
    chargerGainMensuel(user, moisCh, anneeCh);
    chargergerDetailGain(user, moisCh, anneeCh);
}
function openEditIframeBoutik(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    document.getElementById('titleRenew').textContent = "Renouveler " + cells.eq(2).text();
    $("#RenewPartId").val(cells.eq(0).text());
    $('#overlay').show();             // afficher l’overlay
    $('#RenewPartModal').addClass('show');
}
function fermerRenewPartIframe() {
    $('#RenewPartModal').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}
function formatChiffreInputAvecSepMilier(input) {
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

    input.addEventListener('input', function () {
        let value = input.value.replace(/\s/g, '');
        if (!isNaN(value) && value !== "") {
            input.value = value.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
        }
    });
}
function openEditIframePart(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    $("#idPartEdit").val(cells.eq(0).text());
    $("#nom_complet_responsable").val(cells.eq(1).text());
    $("#telephone_responsable").val(cells.eq(2).text());
    $("#adresse_responsable").val(cells.eq(3).text());
    $("#email_responsable").val(cells.eq(4).text());
    $("#password_responsable").val(cells.eq(5).text());
    $("#confirm_password_responsable").val(cells.eq(5).text());
    document.getElementById('titleAddPart').textContent = "Edition Partenaire";
    document.getElementById('fullscreen_popup').style.display = "block";

    document.getElementById('telephone_responsable').disabled = true;
}
function openEditIframeSuperv(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    $("#idPartEdit").val(cells.eq(0).text());
    $("#nom_complet_responsable").val(cells.eq(1).text());
    $("#telephone_responsable").val(cells.eq(2).text());
    $("#adresse_responsable").val(cells.eq(3).text());
    $("#email_responsable").val(cells.eq(4).text());
    $("#password_responsable").val(cells.eq(5).text());
    $("#confirm_password_responsable").val(cells.eq(5).text());
    document.getElementById('titleAddPart').textContent = "Edition Partenaire";
    document.getElementById('fullscreen_popup').style.display = "block";

    document.getElementById('telephone_responsable').disabled = true;
}
function openEditIframeVendeur(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    $("#idPartEdit").val(cells.eq(0).text());
    $("#nom_complet_responsable").val(cells.eq(1).text());
    $("#telephone_responsable").val(cells.eq(2).text());
    $("#adresse_responsable").val(cells.eq(3).text());
    $("#email_responsable").val(cells.eq(4).text());
    $("#password_responsable").val(cells.eq(5).text());
    $("#confirm_password_responsable").val(cells.eq(5).text());
    document.getElementById('titleAddPart').textContent = "Edition Vendeur";
    document.getElementById('fullscreen_popup').style.display = "block";

    document.getElementById('telephone_responsable').disabled = true;
}
function SupIframePart(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deletePartId").val(cells.eq(0).text());
    $("#deleteProdMsgPart").html("Voulez-vous supprimer :<strong>" + cells.eq(1).text() + "</strong>");

    $('#overlay').show();             // afficher l’overlay
    $('#deletePartModal').addClass('show');
}
function SupIframeSuperv(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deletePartId").val(cells.eq(0).text());
    $("#deleteProdMsgPart").html("Voulez-vous supprimer :<strong>" + cells.eq(1).text() + "</strong>");

    $('#overlay').show();             // afficher l’overlay
    $('#deletePartModal').addClass('show');
}
function fermerSupPartIframe() {
    $('#deletePartModal').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
    document.getElementById('bloquerSupPart').textContent = "";
}
function confirmDeletePart() {
    const id = $('#deletePartId').val();

    document.getElementById('ouiSupPart').disabled = true;
    document.getElementById('nonSupPart').disabled = true;
    $.ajax({
        url: '/CRUD/DeletePartenaire',
        method: 'POST',
        data: {
            idAut: id,
            typeUser: addPartenaire
        },
        success: function (data) {
            document.getElementById('ouiSupPart').disabled = false;
            document.getElementById('nonSupPart').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                if (addPartenaire == "partenaire") {
                    GetPartenaire(user);
                } else {
                    GetSuperviseur();
                    GetVendeur();
                }
                setTimeout(function () {
                    fermerSupPartIframe();
                    $('.alert_Param').addClass("hide").removeClass("show");
                }, 2500);
            } else {
                document.getElementById('bloquerSupPart').textContent = data.message;
                setTimeout(function () {
                    document.getElementById('bloquerSupPart').textContent = "";
                }, 2500)
            }
        },
        error: function () {
            alert("Erreur lors de la suppression");
        }
    });
}
function offEmployerShop(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    var id = cells.eq(0).text();
    $.ajax({
        url: '/CRUD/DesactiverEmployeActivite',
        method: 'POST',
        data: {
            idAut: id,
        },
        success: function (data) {
            $('.alert_Param').removeClass("hide").addClass("show showAlert");
            $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
            chargerEmployeBoutik(activite);
            setTimeout(function () {
                $('.alert_Param').addClass("hide").removeClass("show");
            }, 2500);
        },
        error: function () {
            alert("Erreur lors de la suppression");
        }
    });
}
function OffIframePart(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    var id = cells.eq(0).text();
    $.ajax({
        url: '/CRUD/DesactiverPartenaire',
        method: 'POST',
        data: {
            idAut: id,
            typeUser: addPartenaire,
        },
        success: function (data) {
            $('.alert_Param').removeClass("hide").addClass("show showAlert");
            $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
            switch (addPartenaire) {
                case "partenaire":
                    GetPartenaire(user);
                    break;
                case "superviseur":
                    GetSuperviseur();
                    break;
                case "vendeur":
                    GetVendeur();
                    break;
            }
            setTimeout(function () {
                $('.alert_Param').addClass("hide").removeClass("show");
            }, 2500);
        },
        error: function () {
            alert("Erreur lors de la suppression");
        }
    });
}
var addPart = function () {
    var idPart = $("#idPartEdit").val();
    if (!validerChamps()) return;
    const objData = collecterDonneesFormulaire();
    document.getElementById('addPart').disabled = true;
    $.ajax({
        url: "/CRUD/responsable_insert",
        type: "POST",
        contentType: "application/json; charset=utf-8",
        data: JSON.stringify(objData),
        success: function (data) {
            document.getElementById('addPart').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide");
                $('.alert_Param').addClass("show");
                $('.alert_Param').addClass("showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                setTimeout(function () {
                    $('.alert_Param').addClass("hide");
                    $('.alert_Param').removeClass("show");
                    switch (addPartenaire) {
                        case "partenaire":
                            GetPartenaire(user);
                            break;
                        case "superviseur":
                            GetSuperviseur();
                            break;
                        case "vendeur":
                            GetVendeur();
                            break;
                    }
                    document.getElementById('fermerPart').click();
                    reset();
                }, 2500)
            } else {
                $("#telephone_responsable").siblings('span.erreur').html(data.message).css('display', 'block');
            }
        },
        error: function () {
            alert("Erreur lors de l'envoi des données.");
        }
    });
}
function validerChamps() {
    let isValid = true;
    const champs = [
        { id: "#nom_complet_responsable", nom: "nom complet" },
        { id: "#telephone_responsable", nom: "Téléphone" },
        { id: "#password_responsable", nom: "mot de passe " },
        { id: "#adresse_responsable", nom: "Adresse " },
    ];
    champs.forEach(c => {
        const val = $(c.id).val().trim();
        if (!val) {
            isValid = false;
            $(c.id).siblings("span.erreur").html(`${c.nom} est obligatoire`).show();
        } else {
            $(c.id).siblings("span.erreur").html("").hide();
        }
    });
    // Vérification mot de passe == confirmation
    const pass = $("#password_responsable").val();
    const confPass = $("#confirm_password_responsable").val();
    if (pass && confPass && pass !== confPass) {
        isValid = false;
        $("#confirm_password_responsable").siblings("span.erreur").html("Les mots de passe ne correspondent pas").show();
    }
    const observationVal = $("#observation_user").val();
    //if (!observationVal || observationVal === "0") {
    //    isValid = false;
    //    $("#observation_user").siblings("span.erreur").html("Observation est obligatoire").show();
    //} else {
    //    $("#observation_user").siblings("span.erreur").html("").hide();
    //}
    const email = $("#email_responsable").val();
    if (email.trim() !== '') {
        var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            isValid = false;
            $("#email_responsable").siblings('span.erreur').html("Email invalide").css('display', 'block');
        }
    }
    return isValid;
}
function collecterDonneesFormulaire() {
    return {
        idPart: $("#idPartEdit").val(),
        niveauUser: addPartenaire,
        nom_completU: $("#nom_complet_responsable").val(),
        phoneUt: $("#telephone_responsable").val(),
        emailUt: $("#email_responsable").val(),
        passwordUt: $("#password_responsable").val(),
        adresseUt: $("#adresse_responsable").val(),
        observation_U: $("#observation_user").val(),
    }
}

function reset() {
    $("#idPartEdit").val('');
    $("#nom_complet_responsable").val('');
    $("#telephone_responsable").val('');
    $("#email_responsable").val('');
    $("#password_responsable").val('');
    $("#adresse_responsable").val('');
    $("#observation_user").val("0");
    $('.input_focus').siblings('span.erreur').hide();


    document.getElementById('telephone_responsable').disabled = false;
}
function detailDepense(id) {
    openModal('gainModal');
    chargergerDetailGain(id, mois, annee);
}
function openHistorieIframePart(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    document.getElementById('namePartenaire').innerHTML = "🏛️ " + cells.eq(1).text();
    var idBouti = cells.eq(0).text();
    userID = idBouti;
    $('#idBt').val(idBouti);
    openModal('BoutiqueModal');
    chargerBoutique(idBouti);
}
function closePartVendeur() {
    document.getElementById('fullscreen_popupPartVendeur').style.display = "none";
}
function openPartenaireAffect(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");
    var idV = cells.eq(0).text();
    document.getElementById('titleVendeurGestion').textContent = cells.eq(1).text();
    document.getElementById('fullscreen_popupPartVendeur').style.display = "block";
    GetPartenaireVendeur(idV);
}
$("#listCommercialSimul").change(function () {
    GetPartenaireSimulation($(this).val());
})
function openSmartAdminIframe(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");

    var idUs = cells.eq(0).text();
    var nomUser = cells.eq(1).text();
    $("#nomSimuleCpte").html(nomUser);
    $('#idUserVue').val(idUs);
    openModal('CompteUserModal');
    GetDataCommercial(idUs);
    GetDataCommercialSimul(idUs);
}
function reloadBoutique() {
    var idBouti = $('#idBt').val();
    chargerBoutique(idBouti);
}
function voirEmploye(idB) {
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeListEmploye').addClass('show');
    if (window.innerWidth <= 576) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    chargerEmployeBoutik(idB);
}
function voirDetails(idB) {
    $("#idBHistorie").val(idB);
    $('#overlay').show();             // afficher l’overlay
    $('#editIframeHistorie').addClass('show');
    chargerHistorique(idB);
}
function FermerHistorieDet() {
    $('.erreur').text('');
    $('#overlay').hide();             // afficher l’overlay
    $('#editIframeHistorie').removeClass('show');
}
function FermerListerEmpl() {
    $('.erreur').text('');
    $('#overlay').hide();             // afficher l’overlay
    $('#editIframeListEmploye').removeClass('show');
}
function listBoutique() {
    $.get("/CRUD/ListBoutique", function (response) {
        if (response.success) {
            const rows = response.data.map(item => {
                const adresseBrute = item.adresse || "";
                const adresseAffichee = adresseBrute.length > 50
                    ? adresseBrute.substring(0, 50) + "..."
                    : adresseBrute;
                var hidden = "";
                var style = "";
                if (item.etat == "En cours") {
                    hidden = "hidden";
                    style = "color:green;font-size:12px;";
                } else {
                    hidden = "";
                    style = "color:red;font-size:12px;";
                }
                return `
                    <tr>
                        <td hidden>${item.idAct}</td>
                        <td>${item.partenaire}</td>
                        <td>${item.denomination} (${item.telephone})</td>
                        <td title="${adresseBrute.replace(/"/g, '&quot;')}">${adresseAffichee}</td>
                        <td>${item.dateDebut}</td>
                        <td>${item.dateFin}</td>
                        <td style='${style};text-align:right'>
                            ${item.etat}
                            <button ${hidden} class='buttonAct edit' onclick="openEditIframeBoutik(this)" id="openEditIframeBoutik" title="Renouveler ${item.denomination}"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>    
                        </td>
                    </tr>
                `;
            });

            populateTable("#tabBoutique", null, rows);
        } else {
            alert(response.message);
        }
    });
}
function chargergerDetailGain(monIdAut, mois, annee) {
    $.get("/CRUD/GetDetailsGainByRole", {
        idAut: monIdAut,
        mois: mois,
        annee: annee
    }, function (res) {
        if (res.success) {
            const data = res.data;
            let html = "<table class='tabData' style='width:100%; border-collapse:collapse'><thead class='sticky-top bg-white'><tr>" +
                "<th>Denomination</th><th>Téléphone</th><th>Adresse</th><th>Date</th><th>Montant</th>";

            let showGain10 = false, showGain7 = false, showAdminGain = false;

            if (data.length > 0) {
                if ('Gain10' in data[0]) {
                    showGain10 = true;
                    html += "<th>Gain 10%</th><th>Gain 3%</th>";
                } else if ('Gain7' in data[0]) {
                    showGain7 = true;
                    html += "<th>Gain 7%</th>";
                } else if ('Gain100' in data[0] && 'Gain90' in data[0]) {
                    showAdminGain = true;
                    html += "<th>Gain 100%</th><th>Gain 90%</th>";
                }
            }

            html += "</tr></thead><tbody>";

            let Alltotal = 0, totalGain10 = 0, totalGain7 = 0, totalGain3 = 0, totalGain100 = 0, totalGain90 = 0;

            data.forEach(item => {
                html += "<tr>";
                html += `<td>${item.Denomination}</td>`;
                html += `<td>${item.Phone}</td>`;
                html += `<td>${item.Adresse}</td>`;
                html += `<td>${item.date}</td>`;
                html += `<td style="text-align:right">${item.montant.toLocaleString()}</td>`;
                Alltotal += item.montant;

                if (showGain10) {
                    totalGain10 += item.Gain10;
                    totalGain3 += item.Gain3;
                    html += `<td style='text-align:right'>${item.Gain10.toLocaleString()}</td>`;
                    html += `<td style='text-align:right'>${item.Gain3.toLocaleString()}</td>`;
                } else if (showGain7) {
                    totalGain7 += item.Gain7;
                    html += `<td style='text-align:right'>${item.Gain7.toLocaleString()}</td>`;
                } else if (showAdminGain) {
                    totalGain100 += item.Gain100;
                    totalGain90 += item.Gain90;
                    html += `<td style='text-align:right'>${item.Gain100.toLocaleString()}</td>`;
                    html += `<td style='text-align:right'>${item.Gain90.toLocaleString()}</td>`;
                }

                html += "</tr>";
            });

            html += "</tbody><tfoot><tr>";
            html += "<th colspan='4' style='text-align:center;background-color:#77B5FE'>Total</th>";
            html += `<th style='text-align:right;background-color:#77B5FE'>${Alltotal.toLocaleString()}</th>`;

            if (showGain10) {
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain10.toLocaleString()}</th>`;
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain3.toLocaleString()}</th>`;
            } else if (showGain7) {
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain7.toLocaleString()}</th>`;
            } else if (showAdminGain) {
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain100.toLocaleString()}</th>`;
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain90.toLocaleString()}</th>`;
            }

            html += "</tr></tfoot></table>";

            $("#conteneurDetailGain").html(html);
        } else {
            alert(res.message || "Erreur lors de la récupération des détails.");
        }
    });
}


function chargergerDetailGain(monIdAut, mois, annee) {
    $.get("/CRUD/GetDetailsGainByRole", {
        idAut: monIdAut,
        mois: mois,
        annee: annee
    }, function (res) {
        if (res.success) {
            const data = res.data;
            let html = "<table class='tabData' style='width:100%; border-collapse:collapse'><thead class='sticky-top bg-white'><tr>" +
                "<th>Denomination</th><th>Téléphone</th><th>Adresse</th><th>Date</th><th>Montant</th>";

            let showGain10 = false, showGain7 = false, showAdminGain = false;

            if (data.length > 0) {
                if ('Gain10' in data[0]) {
                    showGain10 = true;
                    html += "<th>Gain 10%</th><th>Gain 3%</th>";
                } else if ('Gain7' in data[0]) {
                    showGain7 = true;
                    html += "<th>Gain 7%</th>";
                } else if ('Gain100' in data[0] && 'Gain90' in data[0]) {
                    showAdminGain = true;
                    html += "<th>Gain 100%</th><th>Gain 90%</th>";
                }
            }

            html += "</tr></thead><tbody>";

            let Alltotal = 0, totalGain10 = 0, totalGain7 = 0, totalGain3 = 0, totalGain100 = 0, totalGain90 = 0;

            data.forEach(item => {
                html += "<tr>";
                html += `<td>${item.Denomination}</td>`;
                html += `<td>${item.Phone}</td>`;
                html += `<td>${item.Adresse}</td>`;
                html += `<td>${item.date}</td>`;
                html += `<td style="text-align:right">${item.montant.toLocaleString()}</td>`;
                Alltotal += item.montant;

                if (showGain10) {
                    totalGain10 += item.Gain10;
                    totalGain3 += item.Gain3;
                    html += `<td style='text-align:right'>${item.Gain10.toLocaleString()}</td>`;
                    html += `<td style='text-align:right'>${item.Gain3.toLocaleString()}</td>`;
                } else if (showGain7) {
                    totalGain7 += item.Gain7;
                    html += `<td style='text-align:right'>${item.Gain7.toLocaleString()}</td>`;
                } else if (showAdminGain) {
                    totalGain100 += item.Gain100;
                    totalGain90 += item.Gain90;
                    html += `<td style='text-align:right'>${item.Gain100.toLocaleString()}</td>`;
                    html += `<td style='text-align:right'>${item.Gain90.toLocaleString()}</td>`;
                }

                html += "</tr>";
            });

            html += "</tbody><tfoot><tr>";
            html += "<th colspan='4' style='text-align:center;background-color:#77B5FE'>Total</th>";
            html += `<th style='text-align:right;background-color:#77B5FE'>${Alltotal.toLocaleString()}</th>`;

            if (showGain10) {
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain10.toLocaleString()}</th>`;
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain3.toLocaleString()}</th>`;
            } else if (showGain7) {
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain7.toLocaleString()}</th>`;
            } else if (showAdminGain) {
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain100.toLocaleString()}</th>`;
                html += `<th style='text-align:right;background-color:#77B5FE'>${totalGain90.toLocaleString()}</th>`;
            }

            html += "</tr></tfoot></table>";

            $("#conteneurDetailGain").html(html);
        } else {
            alert(res.message || "Erreur lors de la récupération des détails.");
        }
    });
}


function chargerEmployeBoutik(idAct) {
    activite = idAct;
    $.ajax({
        url: '/CRUD/GetEmployeBoutique',
        method: 'GET',
        dataType: 'json',
        data: {
            idAct: idAct
        },
        success: function (data) {
            // 2. Préparer les lignes du tableau
            if (Array.isArray(data)) {
                const rows = data
                    .map(item => {
                        var titreEtat = "", etat = "";
                        if (item.statut == "1") {
                            etat = "Désactiver";
                            titreEtat = '<i class="fa-solid fa-toggle-on" style="color:#28a745;margin-right:4px;"></i>';
                        } else {
                            etat = "Activer";
                            titreEtat = '<i class="fa-solid fa-toggle-off" style="color:#dc3545;margin-right:4px;"></i>';
                        }
                        const isActif = item.statut === "1";
                        return `
                            <tr>
                                <td hidden>${item.idAut}</td>
                                <td>${item.nomComplet}</td>
                                <td>${item.telephone}</td>
                                <td>${item.adresse}</td>
                                <td>${item.email}</td>
                                <td style='text-align:center;width:6%'>
                                    <button class='buttonAct offEmployerShop' onclick="offEmployerShop(this)" id="offEmployerShop" title="${etat} ${item.nomComplet}">${titreEtat}</button>
                                </td>
                            </tr>
                        `;
                    });
                // 3. Remplir le tableau
                populateTablePersonnalise('#EmployeBoutikTable', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des clients :', error);
        }
    });
}
function chargerHistorique(idAct) {
    $.ajax({
        url: '/CRUD/HistoriqueMensuelBoutique',
        type: 'GET',
        data: { idAct: idAct },
        success: function (data) {
            const tbody = $("#HistorieBoutikTable tbody");
            tbody.empty();

            if (!data || data.length === 0) {
                tbody.append('<tr><td colspan="2">Aucune activité enregistrée</td></tr>');
                return;
            }

            data.forEach(item => {
                const statutClass = item.statut === "actif" ? "text-success" : "text-danger";
                tbody.append(`
                    <tr>
                        <td>${item.date}</td>
                        <td class="${statutClass}">${item.statut}</td>
                    </tr>
                `);
            });
        },
        error: function () {
            alert("Erreur lors du chargement de l'historique.");
        }
    });
}

function chargerBoutique(idPart) {
    $.ajax({
        url: '/CRUD/GetActivitesEtStatut',
        type: 'GET',
        data: { idAut: idPart },
        success: function (data) {
            afficherBoutiques(data, 'containerBoutique'); // ID du <div> parent
        },
        error: function () {
            alert("Erreur lors du chargement des boutiques.");
        }
    });

}
function afficherBoutiques(boutiques, containerId) {
    const container = document.getElementById(containerId);
    container.innerHTML = ''; // Vider le conteneur

    boutiques.forEach(b => {
        const logo = b.Logo === "" ? "🏪" : "<img style='width:32px;border-radius:8px' src='" + b.Logo + "' class='profile-pic'>";
        const statutClass = b.statut === "actif" ? "open" : "closed";
        const statutText = b.statut === "actif" ? "Ouvert" : "Fermé";

        let joursRestants = "";
        if (b.nbreJourRest !== null) {
            if (parseInt(b.nbreJourRest) < 0) {
                joursRestants = `<span style="color:red;">Expiré depuis le ${b.DateFin}</span>`;
            } else {
                joursRestants = `${b.nbreJourRest} jours restants`;
            }
        }
        var hiddenVueB = "";
        if (role == 5) {
            hiddenVueB = "";
        } else {
            hiddenVueB = "hidden";
        }
        const card = `
            <div class="restaurant-card">
                <div class="card-header">
                    <div class="restaurant-icon">${logo}</div>
                    <div class="restaurant-info">
                        <h4>${b.Denomination}</h4>
                        <div class="location">${b.Adresse}</div>
                    </div>
                </div>
                <div class="status-info">
                    <div class="status">
                        <div class="status-dot ${statutClass}"></div>
                        <span class="status-text ${statutClass}">${statutText}</span>
                    </div>
                    <div class="remaining-time">${joursRestants}</div>
                </div>
                <div class="phone">📞 ${b.Phone}</div>
                <div class="actions">
                    <button class="btn btn-sm btn-primary" onclick="voirDetails(${b.idAct})">
                        <span>📋</span> Détails
                    </button>
                    <button ${hiddenVueB} class="btn btn-sm btn-primary" onclick="voirEmploye(${b.idAct})">
                        <span><i class='fa fa-user'></i></span> Employé(s)
                    </button>
                    <button ${hiddenVueB} class="btn-delete"
                            data-translate="action.delete"
                            data-store-id="${b.idAct}"
                            data-store-name="${b.Denomination}"
                            data-store-address="${b.Adresse}">
                        <i class="fas fa-trash-alt me-1"></i>
                        <span data-translate="action.delete" hidden>Supprimer</span>
                    </button>
                </div>
            </div>
        `;
        container.insertAdjacentHTML('beforeend', card);
    });
}
function GetDataCommercialSimul(id) {
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'JSON',
        contentType: 'application/json; charset=utf-8',
        data: {
            idAut: id
        },
        url: '/CRUD/GetListCommercial',
        success: function (data) {
            if (Array.isArray(data)) {
                const rows = data
                    .map(item => {
                        return `
                            <tr>
                                <td hidden>${item.id}</td>
                                <td> ${item.nom}</td>
                                <td>${item.telephone}</td>
                                <td>${item.adresse}</td>
                            </tr>
                        `;
                    });
                // 3. Remplir le tableau
                populateTable('#tabCommercialSimul', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        }
    });
}
function GetDataCommercial(id) {
    $.ajax({
        async: true,
        type: 'GET',
        dataType: 'JSON',
        contentType: 'application/json; charset=utf-8',
        data: {
            idAut: id
        },
        url: '/CRUD/GetListCommercial',
        success: function (data) {
            var $select = $('#listCommercialSimul');
            $select.empty();
            let list = data;
            $.each(list, function (index, row) {
                $select.append("<option value='" + row.id + "'>" + row.nom + "(" + row.telephone + ")</option>");
            });
            populateSelect($('#listCommercial'), list, 'id', item => item.nom + ' (' + item.telephone + ')', 'Moi');
            if (role == "5") {
                user = $("#listCommercialSimul").val();
                GetPartenaireSimulation(user);
            } else {
                user = $("#listCommercial").val();
                GetPartenaire(user);
            }
        }
    });
}
function populateSelect($select, data, valueField, textFieldOrFunc, defaultText = null) {
    $select.empty();

    if (defaultText !== null) {
        $select.append(
            $('<option>', {
                value: '0',
                text: defaultText,
                disabled: false,
                selected: true
            })
        );
    }

    if (Array.isArray(data)) {
        data.forEach(item => {
            const text = typeof textFieldOrFunc === 'function'
                ? textFieldOrFunc(item)
                : item[textFieldOrFunc];

            $select.append(
                $('<option>', {
                    value: item[valueField],
                    text: text
                })
            );
        });
    }
}
function chargerGainMensuel(idAut, mois, annee) {
    $.ajax({
        url: '/CRUD/GetGainByRole',
        method: 'GET',
        data: {
            idAut: idAut,
            mois: mois,
            annee: annee,
        },
        dataType: 'json',
        success: function (data) {
            if (data && data.success) {
                $('#periodeGain').text(`${data.moisAnnee}`);
                $('#total-gain').text(`${data.description} F CFA`);

            } else {
                $('#total-gain').text("0 F CFA");
            }
        },
        error: function (xhr, status, error) {
            console.error("Erreur lors de la récupération du gain :", error);
            $('#total-gain').text("Erreur");
        }
    });
}



function GetPartenaire(user) {
    var checkHidden = '';
    if (role == "5") {
        checkHidden = '';
    } else {
        checkHidden = 'hidden';
    }
    $.ajax({
        url: '/CRUD/GetPartenaire',
        method: 'GET',
        dataType: 'json',
        data: {
            user: user
        },
        success: function (data) {

            // 2. Préparer les lignes du tableau
            if (Array.isArray(data)) {
                const rows = data
                    .sort((a, b) => {
                        // "actif" doit venir avant "inactif"
                        if (a.etatActif === "actif" && b.etatActif !== "actif") return -1;
                        if (a.etatActif !== "actif" && b.etatActif === "actif") return 1;
                        return 0;
                    })
                    .map(item => {
                        var titreEtat = "", etat = "";
                        if (item.statut == "1") {
                            etat = "Désactiver";
                            titreEtat = '<i class="fa-solid fa-toggle-on" style="color:#28a745;margin-right:4px;"></i>';
                        } else {
                            etat = "Activer";
                            titreEtat = '<i class="fa-solid fa-toggle-off" style="color:#dc3545;margin-right:4px;"></i>';
                        }
                        const isActif = item.etatActif === "actif";
                        const statutColor = isActif ? 'green' : 'red';
                        const statutText = isActif ? 'Actif' : 'Inactif';

                        return `
                            <tr>
                                <td hidden>${item.id}</td>
                                <td> ${item.nom}</td>
                                <td>${item.telephone}</td>
                                <td>${item.adresse}</td>
                                <td>${item.email}</td>
                                <td hidden>${item.pass}</td>
                                <td hidden>${item.statut}</td>
                                <td width="2%" style="text-align:center">
                                    <span style="display:inline-flex;align-items:center;">
                                        <span style="width:10px;height:10px;border-radius:50%;background-color:${statutColor};display:inline-block;margin-right:6px;"></span>
                                        
                                    </span>
                                </td>
                                <td style='text-align:center;width:6%'>
                                    <button class='buttonAct edit' onclick="openHistorieIframePart(this)" id="HistoriePart" title="Détail ${item.nom}" style="color:#fff">Détail</button>
                                    <button ${checkHidden} class='buttonAct edit' onclick="openEditIframePart(this)" id="EditPart" title="Modifier ${item.nom}"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>
                                    <button ${checkHidden} class='buttonAct sup' onclick="SupIframePart(this)" id="SupPart" title="Supprimer ${item.nom}"><i class="fa-solid fa-trash" style="color:#fff"></i></button>
                                    <button ${checkHidden} class='buttonAct offEmployer' onclick="OffIframePart(this)" id="OffIframePart" title="${etat} ${item.nom}">${titreEtat}</button>
                                </td>
                            </tr>
                        `;
                    });
                // 3. Remplir le tableau
                populateTable('#tabPartenaire', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des clients :', error);
        }
    });
}

function GetPartenaireVendeur(user) {
    var checkHidden = '';
    if (role == "5") {
        checkHidden = '';
    } else {
        checkHidden = 'hidden';
    }
    $.ajax({
        url: '/CRUD/GetPartenaire',
        method: 'GET',
        dataType: 'json',
        data: {
            user: user
        },
        success: function (data) {

            // 2. Préparer les lignes du tableau
            if (Array.isArray(data)) {
                const rows = data
                    .sort((a, b) => {
                        // "actif" doit venir avant "inactif"
                        if (a.etatActif === "actif" && b.etatActif !== "actif") return -1;
                        if (a.etatActif !== "actif" && b.etatActif === "actif") return 1;
                        return 0;
                    })
                    .map(item => {
                        var titreEtat = "", etat = "";
                        if (item.statut == "1") {
                            etat = "Désactiver";
                            titreEtat = '<i class="fa-solid fa-toggle-on" style="color:#28a745;margin-right:4px;"></i>';
                        } else {
                            etat = "Activer";
                            titreEtat = '<i class="fa-solid fa-toggle-off" style="color:#dc3545;margin-right:4px;"></i>';
                        }
                        const isActif = item.etatActif === "actif";
                        const statutColor = isActif ? 'green' : 'red';
                        const statutText = isActif ? 'Actif' : 'Inactif';

                        return `
                            <tr>
                                <td hidden>${item.id}</td>
                                <td> ${item.nom}</td>
                                <td>${item.telephone}</td>
                                <td>${item.adresse}</td>
                                <td>${item.email}</td>
                                <td hidden>${item.pass}</td>
                                <td hidden>${item.statut}</td>
                                <td width="2%" style="text-align:center">
                                    <span style="display:inline-flex;align-items:center;">
                                        <span style="width:10px;height:10px;border-radius:50%;background-color:${statutColor};display:inline-block;margin-right:6px;"></span>
                                        
                                    </span>
                                </td>
                                <td style='text-align:center;width:6%'>
                                    <button class='buttonAct edit' onclick="openHistorieIframePart(this)" id="HistoriePart" title="Détail ${item.nom}" style="color:#fff">Détail</button>
                                </td>
                            </tr>
                        `;
                    });
                // 3. Remplir le tableau
                populateTable('#tabPartenaireVendeur', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des clients :', error);
        }
    });
}
function GetPartenaireSimulation(user) {
    $.ajax({
        url: '/CRUD/GetPartenaire',
        method: 'GET',
        dataType: 'json',
        data: {
            user: user
        },
        success: function (data) {

            // 2. Préparer les lignes du tableau
            if (Array.isArray(data)) {
                const rows = data
                    .sort((a, b) => {
                        // "actif" doit venir avant "inactif"
                        if (a.etatActif === "actif" && b.etatActif !== "actif") return -1;
                        if (a.etatActif !== "actif" && b.etatActif === "actif") return 1;
                        return 0;
                    })
                    .map(item => {
                        var titreEtat = "", etat = "";
                        if (item.statut == "1") {
                            etat = "Désactiver";
                            titreEtat = '<i class="fa-solid fa-toggle-on" style="color:#28a745;margin-right:4px;"></i>';
                        } else {
                            etat = "Activer";
                            titreEtat = '<i class="fa-solid fa-toggle-off" style="color:#dc3545;margin-right:4px;"></i>';
                        }
                        const isActif = item.etatActif === "actif";
                        const statutColor = isActif ? 'green' : 'red';
                        const statutText = isActif ? 'Actif' : 'Inactif';

                        return `
                            <tr>
                                <td hidden>${item.id}</td>
                                <td> ${item.nom}</td>
                                <td>${item.telephone}</td>
                                <td>${item.adresse}</td>
                                <td>${item.email}</td>
                                <td hidden>${item.pass}</td>
                                <td hidden>${item.statut}</td>
                                <td width="2%" style="text-align:center">
                                    <span style="display:inline-flex;align-items:center;">
                                        <span style="width:10px;height:10px;border-radius:50%;background-color:${statutColor};display:inline-block;margin-right:6px;"></span>
                                        
                                    </span>
                                </td>
                            </tr>
                        `;
                    });
                // 3. Remplir le tableau
                populateTable('#tabPartenaireSimul', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des clients :', error);
        }
    });
}
function GetSuperviseur() {
    $.ajax({
        url: '/CRUD/GetSuperviseur',
        method: 'GET',
        dataType: 'json',
        data: {},
        success: function (data) {

            // 2. Préparer les lignes du tableau
            if (Array.isArray(data)) {
                const rows = data.map(item => {
                    var titreEtat = "", etat = "";
                    if (item.statut == "1") {
                        etat = "Désactiver";
                        titreEtat = '<i class="fa-solid fa-toggle-on" style="color:#28a745;margin-right:4px;"></i>';
                    } else {
                        etat = "Activer";
                        titreEtat = '<i class="fa-solid fa-toggle-off" style="color:#dc3545;margin-right:4px;"></i>';
                    }

                    return `
                            <tr>
                                <td hidden>${item.id}</td>
                                <td>${item.nom}</td>
                                <td>${item.telephone}</td>
                                <td>${item.adresse}</td>
                                <td>${item.email}</td>
                                <td hidden>${item.pass}</td>
                                <td hidden>${item.statut}</td>
                                <td style='text-align:center;width:6%'>
                                    <button type="button" class='buttonAct edit' onclick="openSmartAdminIframe(this)" id="openSmartAdminIframe" title="Détail ${item.nom}" style="color:#fff">Détail</button>
                                    <button class='buttonAct edit' onclick="openEditIframeSuperv(this)" id="openEditIframeSuperv" title="Modifier ${item.nom}"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>
                                    <button class='buttonAct sup' onclick="SupIframeSuperv(this)" id="SupIframeSuperv" title="Supprimer ${item.nom}"><i class="fa-solid fa-trash" style="color:#fff"></i></button>
                                    <button class='buttonAct offEmployer' onclick="OffIframePart(this)" id="OffIframeSuperv" title="${etat} ${item.nom}">${titreEtat}</button>
                                </td>
                            </tr>
                        `;
                });
                // 3. Remplir le tableau
                populateTable('#tabSuperviseur', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des clients :', error);
        }
    });
}
function GetVendeur() {
    $.ajax({
        url: '/CRUD/GetVendeur',
        method: 'GET',
        dataType: 'json',
        data: {},
        success: function (data) {

            // 2. Préparer les lignes du tableau
            if (Array.isArray(data)) {
                const rows = data.map(item => {
                    var titreEtat = "", etat = "";
                    if (item.statut == "1") {
                        etat = "Désactiver";
                        titreEtat = '<i class="fa-solid fa-toggle-on" style="color:#28a745;margin-right:4px;"></i>';
                    } else {
                        etat = "Activer";
                        titreEtat = '<i class="fa-solid fa-toggle-off" style="color:#dc3545;margin-right:4px;"></i>';
                    }

                    return `
                            <tr>
                                <td hidden>${item.id}</td>
                                <td>${item.nom}</td>
                                <td>${item.telephone}</td>
                                <td>${item.adresse}</td>
                                <td>${item.email}</td>
                                <td hidden>${item.pass}</td>
                                <td hidden>${item.statut}</td>
                                <td style='text-align:center;width:6%'>
                                    <button class='buttonAct edit' onclick="openPartenaireAffect(this)" id="PartAffect" title="Détail ${item.nom}" style="color:#fff">Détail</button>
                                    <button class='buttonAct edit' onclick="openEditIframeVendeur(this)" id="openEditIframeVendeur" title="Modifier ${item.nom}"><i class="fa-solid fa-pencil" style="color:#fff"></i></button>
                                    <button class='buttonAct sup' onclick="SupIframeSuperv(this)" id="SupIframeSuperv" title="Supprimer ${item.nom}"><i class="fa-solid fa-trash" style="color:#fff"></i></button>
                                    <button class='buttonAct offEmployer' onclick="OffIframePart(this)" id="OffIframePart" title="${etat} ${item.nom}">${titreEtat}</button>
                                </td>
                            </tr>
                        `;
                });
                // 3. Remplir le tableau
                populateTable('#tabVendeur', null, rows);
            } else {
                console.warn('Format de données inattendu', data);
            }
        },
        error: function (xhr, status, error) {
            console.error('Erreur lors de la récupération des clients :', error);
        }
    });
}
function openModal(modalId) {
    document.getElementById(modalId).style.display = 'block';
    document.body.style.overflow = 'hidden'; // Empêcher le défilement en arrière-plan
}
function closeModal(modalId) {
    if (modalId == "gainModal") {
        user = $("#idAUtUS").val();
        chargerGainMensuel(user, mois, annee);
        chargergerDetailGain($("#idAUtUS").val(), mois, annee);
    }
    document.getElementById(modalId).style.display = 'none';
    document.body.style.overflow = 'auto'; // Réactiver le défilement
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
function populateTablePersonnalise(tableId, headers, rows) {
    const $tbody = $(`${tableId} tbody`);
    if ($.fn.DataTable.isDataTable(tableId)) {
        $(tableId).DataTable().destroy();
        $tbody.empty();
    }

    rows.forEach(row => $tbody.append(row));
    initDataTablePersonnalise(tableId);
}

function initDataTablePersonnalise(selector) {
    $(selector).DataTable({
        pageLength: 50,
        lengthMenu: [[50, 100, 150, 200, -1], [50, 100, 150, 200, "Tous"]],
        responsive: true,
        lengthChange: true,
        scrollY: '250px',
        scrollX: true,
        scrollCollapse: true,
        paging: false,
        ordering: false,
        deferRender: true,
        scroller: true,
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
}





// Event delegation pour les boutons de suppression
document.addEventListener('DOMContentLoaded', function () {
    // Gérer tous les clics sur les boutons de suppression
    document.addEventListener('click', function (e) {
        // Vérifier si c'est un bouton de suppression ou un enfant du bouton
        const deleteBtn = e.target.closest('.btn-delete');
        if (deleteBtn) {
            e.preventDefault();

            const storeId = parseInt(deleteBtn.getAttribute('data-store-id'));
            const storeName = deleteBtn.getAttribute('data-store-name');
            const storeAddress = deleteBtn.getAttribute('data-store-address');

            confirmDeleteStore(storeId, storeName, storeAddress);
        }
    });
});

// Variables globales pour la suppression
let storeToDeleteId = null;
let deleteStep = 1;

// Fonction pour ouvrir le modal de confirmation
function confirmDeleteStore(idAct, denomination, address) {
    storeToDeleteId = idAct;
    deleteStep = 1;

    // Mettre à jour les informations de la boutique (décoder les entités HTML si nécessaire)
    document.getElementById('deleteStoreName').textContent = decodeHtmlEntities(denomination);
    document.getElementById('deleteStoreAddress').textContent = decodeHtmlEntities(address);

    // Afficher le premier avertissement
    document.getElementById('deleteWarningStep1').style.display = 'block';
    document.getElementById('deleteWarningStep2').style.display = 'none';

    // Réinitialiser le bouton
    const btnConfirm = document.getElementById('btnConfirmDelete');
    btnConfirm.disabled = false;
    btnConfirm.innerHTML = '<i class="fas fa-check me-2"></i><span data-translate="delete.confirm">' +
        (translator.getCurrentLanguage() === 'fr' ? 'Oui, supprimer' :
            translator.getCurrentLanguage() === 'en' ? 'Yes, delete' :
                'نعم، احذف') + '</span>';

    // Ouvrir le modal
    const modal = document.getElementById('modalDeleteConfirm');
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';

    // Attacher l'événement de confirmation
    btnConfirm.onclick = handleDeleteConfirmation;
}

// Fonction pour décoder les entités HTML
function decodeHtmlEntities(text) {
    if (!text) return '';
    const textarea = document.createElement('textarea');
    textarea.innerHTML = text;
    return textarea.value;
}

// Fonction pour gérer la confirmation (2 étapes)
function handleDeleteConfirmation() {
    if (deleteStep === 1) {
        // Première étape : montrer le second avertissement
        document.getElementById('deleteWarningStep1').style.display = 'none';
        document.getElementById('deleteWarningStep2').style.display = 'block';
        deleteStep = 2;
    } else {
        // Deuxième étape : supprimer
        deleteStore();
    }
}

// Fonction pour fermer le modal
function closeDeleteModal() {
    const modal = document.getElementById('modalDeleteConfirm');
    modal.classList.remove('show');
    document.body.style.overflow = '';
    storeToDeleteId = null;
    deleteStep = 1;
}
function showAlert(message, type = 'info', options = {}) {
    const {
        title = null,
        duration = 5000,
        closable = true,
        table = null,
        error = null
    } = options;

    // Conteneur des alertes
    const container = document.getElementById('globalAlertContainer');
    if (!container) {
        console.error('Alert container not found');
        return;
    }

    // Créer l'alerte
    const alert = document.createElement('div');
    alert.className = `global-alert ${type}`;

    // Icône selon le type
    const icons = {
        success: '<i class="fas fa-check-circle"></i>',
        error: '<i class="fas fa-exclamation-circle"></i>',
        warning: '<i class="fas fa-exclamation-triangle"></i>',
        info: '<i class="fas fa-info-circle"></i>'
    };

    // Titres par défaut
    const defaultTitles = {
        success: translator.getCurrentLanguage() === 'fr' ? 'Succès' :
            translator.getCurrentLanguage() === 'en' ? 'Success' : 'نجح',
        error: translator.getCurrentLanguage() === 'fr' ? 'Erreur' :
            translator.getCurrentLanguage() === 'en' ? 'Error' : 'خطأ',
        warning: translator.getCurrentLanguage() === 'fr' ? 'Attention' :
            translator.getCurrentLanguage() === 'en' ? 'Warning' : 'تحذير',
        info: translator.getCurrentLanguage() === 'fr' ? 'Information' :
            translator.getCurrentLanguage() === 'en' ? 'Information' : 'معلومات'
    };

    const alertTitle = title || defaultTitles[type] || 'Notification';

    // Construction du HTML
    let detailsHtml = '';
    if (table || error) {
        detailsHtml = '<div class="alert-details">';
        if (table) {
            detailsHtml += `<div class="alert-detail-item"><strong>${translator.getCurrentLanguage() === 'fr' ? 'Table :' :
                translator.getCurrentLanguage() === 'en' ? 'Table:' : 'الجدول:'
                }</strong> ${table}</div>`;
        }
        if (error) {
            detailsHtml += `<div class="alert-detail-item"><strong>${translator.getCurrentLanguage() === 'fr' ? 'Détail :' :
                translator.getCurrentLanguage() === 'en' ? 'Detail:' : 'التفاصيل:'
                }</strong> ${error}</div>`;
        }
        detailsHtml += '</div>';
    }

    alert.innerHTML = `
        <div class="global-alert-icon">
            ${icons[type] || icons.info}
        </div>
        <div class="global-alert-content">
            <div class="global-alert-title">${alertTitle}</div>
            <div class="global-alert-message">${message}</div>
            ${detailsHtml}
        </div>
        ${closable ? `
            <button class="global-alert-close" aria-label="Close">
                <i class="fas fa-times"></i>
            </button>
        ` : ''}
    `;

    // Ajouter au conteneur
    container.appendChild(alert);

    // Bouton de fermeture
    if (closable) {
        const closeBtn = alert.querySelector('.global-alert-close');
        closeBtn.addEventListener('click', () => {
            removeAlert(alert);
        });
    }

    // Auto-fermeture
    if (duration > 0) {
        setTimeout(() => {
            removeAlert(alert);
        }, duration);
    }

    // Fonction pour supprimer l'alerte
    function removeAlert(alertElement) {
        alertElement.classList.add('hiding');
        setTimeout(() => {
            if (alertElement.parentNode) {
                alertElement.parentNode.removeChild(alertElement);
            }
        }, 300);
    }
}
// Fonction raccourcie pour les erreurs avec détails
function showErrorWithDetails(message, table, error) {
    showAlert(message, 'error', {
        table: table,
        error: error,
        duration: 8000 // Plus long pour les erreurs
    });
}

// Fonction raccourcie pour les succès
function showSuccess(message) {
    showAlert(message, 'success', {
        duration: 3000
    });
}

// Fonction raccourcie pour les avertissements
function showWarning(message) {
    showAlert(message, 'warning', {
        duration: 4000
    });
}

// Fonction raccourcie pour les infos
function showInfo(message) {
    showAlert(message, 'info', {
        duration: 4000
    });
}
// Fonction pour supprimer la boutique (VERSION AMÉLIORÉE)
function deleteStore() {
    if (!storeToDeleteId) return;

    const btnConfirm = document.getElementById('btnConfirmDelete');
    btnConfirm.disabled = true;
    btnConfirm.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i><span data-translate="delete.confirming">' +
        (translator.getCurrentLanguage() === 'fr' ? 'Suppression en cours...' :
            translator.getCurrentLanguage() === 'en' ? 'Deleting...' :
                'جاري الحذف...') + '</span>';

    $.ajax({
        url: '/CRUD/DeleteStore',
        method: 'POST',
        data: JSON.stringify({ idAct: storeToDeleteId }),
        contentType: 'application/json',
        success: function (response) {
            if (response.success) {
                showSuccess(response.message);
                setTimeout(() => {
                    closeDeleteModal();
                    chargerBoutique(userID);
                }, 1500);
            } else {
                // Afficher l'erreur avec détails
                showErrorWithDetails(
                    response.message || 'Erreur lors de la suppression',
                    response.table,
                    response.error
                );

                // Réactiver le bouton
                btnConfirm.disabled = false;
                btnConfirm.innerHTML = '<i class="fas fa-check me-2"></i><span data-translate="delete.confirm">' +
                    (translator.getCurrentLanguage() === 'fr' ? 'Oui, supprimer' :
                        translator.getCurrentLanguage() === 'en' ? 'Yes, delete' :
                            'نعم، احذف') + '</span>';
            }
        },
        error: function (xhr, status, error) {
            let errorMsg = translator.getCurrentLanguage() === 'fr' ? 'Erreur lors de la suppression' :
                translator.getCurrentLanguage() === 'en' ? 'Error deleting store' :
                    'خطأ في حذف المتجر';

            let table = null;
            let errorDetail = error;

            // Essayer de parser la réponse d'erreur
            try {
                const response = JSON.parse(xhr.responseText);
                if (response.table) table = response.table;
                if (response.error) errorDetail = response.error;
                if (response.message) errorMsg = response.message;
            } catch (e) {
                // Utiliser l'erreur par défaut
            }

            showErrorWithDetails(errorMsg, table, errorDetail);

            // Réactiver le bouton
            btnConfirm.disabled = false;
            btnConfirm.innerHTML = '<i class="fas fa-check me-2"></i><span data-translate="delete.confirm">' +
                (translator.getCurrentLanguage() === 'fr' ? 'Oui, supprimer' :
                    translator.getCurrentLanguage() === 'en' ? 'Yes, delete' :
                        'نعم، احذف') + '</span>';
        }
    });
}

// Fermer le modal en cliquant en dehors
document.addEventListener('DOMContentLoaded', function () {
    const modal = document.getElementById('modalDeleteConfirm');
    if (modal) {
        modal.addEventListener('click', function (e) {
            if (e.target === modal) {
                closeDeleteModal();
            }
        });
    }
});