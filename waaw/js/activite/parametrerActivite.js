let resetType = '';
let ligneActive = null;
var etatImg1 = false;
$(function () {
    function slugifyNoSpaces(value) {
        if (!value) return "";

        let s = value.toString().toLowerCase().trim();
        s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        s = s.replace(/[^a-z0-9]/g, "");
        return s;
    }
    // Quand on tape dans namedomain => nettoyer mais ne bloque que jusqu'au prochain input denomination
    $("#namedomain").on("input", function () {
        const cleaned = slugifyNoSpaces($(this).val());
        if ($(this).val() !== cleaned) $(this).val(cleaned);
    });
    $('.input_focus').keyup(function () {
        $('.input_focus').siblings('span.erreur').hide();
        document.getElementById('erreurDate').textContent = "";
    })
    $('.input_focus').change(function () {
        $('.input_focus').siblings('span.erreur').hide();
        document.getElementById('erreurDate').textContent = "";
    })
    $('.selectChoix').select2();
    const togglePassword = document.querySelector('#toggle_password');
    const password = document.querySelector('#passwordUs');
    const confirm_password = document.querySelector('#confpassword');
    togglePassword.addEventListener('click', function (e) {
        const type = password.getAttribute('type') === 'password' ? 'text' : 'password';
        password.setAttribute('type', type);
        confirm_password.setAttribute('type', type);
        this.classList.toggle('fa-eye-slash');
    });
    document.getElementById("profileUpload").addEventListener("change", function (event) {
        const file = event.target.files[0];
        if (file && (file.size <= 100 * 1024)) { //100 Ko
            const reader = new FileReader();
            reader.onload = function (e) {
                document.getElementById("profilePic").src = e.target.result;
            };
            reader.readAsDataURL(file);
            document.getElementById('error_img').textContent = "";
            let fileName = file.name;
            let fileExtension = fileName.split('.').pop().toLowerCase();
            if (fileExtension !== 'png' && fileExtension !== 'jpg') {
                // Show error message
                document.getElementById('error_img').textContent = "Only Excel files (.png, .jpg) are allowed.";
                // Reset the file input
                this.value = "";
                return;
            }
        } else {
            var message = 'The image size must not exceed 100 KB.';
            document.getElementById('error_img').textContent = message;
            event.target.value = "";
        }
        setTimeout(function () {
            document.getElementById('error_img').textContent = "";
        }, 2500)
    });
    $("#resetImg").click(function () {
        $("#profilePic").attr("src", "../../images/smartApp.png");
        $("#error_img").html('');
        etatImg1 = true;
    })
    initSignatureCanvas();
    initSignatureUpload();
    initSignatureCamera();
    initCachetUpload();
    initCachetCamera();
    initAutresEditor();
    GetDetailActivite();
})
var signatureDataUrl = null;
var cachetFile = null;
var cachetDataUrl = null;
function initSignatureCanvas() {
    var canvas = document.getElementById('signatureCanvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var drawing = false;
    canvas.addEventListener('mousedown', function (e) {
        drawing = true;
        ctx.beginPath();
        ctx.moveTo(e.offsetX, e.offsetY);
    });
    canvas.addEventListener('mousemove', function (e) {
        if (drawing) {
            ctx.lineTo(e.offsetX, e.offsetY);
            ctx.stroke();
        }
    });
    canvas.addEventListener('mouseup', function () { drawing = false; });
    canvas.addEventListener('mouseleave', function () { drawing = false; });
    document.getElementById('clearSignature').addEventListener('click', function () {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        signatureDataUrl = null;
        $('#signatureUpload').val('');
        $('#signaturePreview').hide();
    });
}
function initSignatureUpload() {
    $('#signatureUpload').on('change', function () {
        var file = this.files[0];
        if (file && file.type.indexOf('image') === 0) {
            var reader = new FileReader();
            reader.onload = function (e) {
                signatureDataUrl = e.target.result;
                $('#signaturePreviewImg').attr('src', signatureDataUrl);
                $('#signaturePreview').show();
                var canvas = document.getElementById('signatureCanvas');
                if (canvas) {
                    var ctx = canvas.getContext('2d');
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                }
            };
            reader.readAsDataURL(file);
        }
    });
}

function initSignatureCamera() {
    var btn = document.getElementById('signatureCameraBtn');
    var modal = document.getElementById('signatureCameraModal');
    var video = document.getElementById('signatureCameraVideo');
    var captureBtn = document.getElementById('signatureCameraCaptureBtn');
    var closeBtn = document.getElementById('signatureCameraModalClose');
    if (!btn || !modal || !video || !captureBtn) return;

    var stream = null;

    function stopCamera() {
        if (stream) {
            stream.getTracks().forEach(function (t) { t.stop(); });
            stream = null;
        }
        video.srcObject = null;
    }

    btn.addEventListener('click', function () {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            alert('Votre navigateur ne supporte pas l\'accès à la caméra.');
            return;
        }
        navigator.mediaDevices.getUserMedia({ video: true })
            .then(function (s) {
                stream = s;
                video.srcObject = stream;
                var bsModal = typeof bootstrap !== 'undefined' && bootstrap.Modal;
                if (bsModal) {
                    var m = bootstrap.Modal.getOrCreateInstance(modal);
                    m.show();
                } else {
                    modal.classList.add('show');
                    modal.style.display = 'block';
                    modal.setAttribute('aria-hidden', 'false');
                    var backdrop = document.createElement('div');
                    backdrop.className = 'modal-backdrop fade show';
                    backdrop.id = 'signatureCameraBackdrop';
                    document.body.appendChild(backdrop);
                }
            })
            .catch(function (err) {
                console.error('Erreur caméra:', err);
                alert('Impossible d\'accéder à la caméra. Vérifiez les autorisations.');
            });
    });

    captureBtn.addEventListener('click', function () {
        if (!video.srcObject || video.readyState < 2) return;
        var canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0);
        signatureDataUrl = canvas.toDataURL('image/png');
        $('#signaturePreviewImg').attr('src', signatureDataUrl);
        $('#signaturePreview').show();
        var sigCanvas = document.getElementById('signatureCanvas');
        if (sigCanvas) {
            var sigCtx = sigCanvas.getContext('2d');
            sigCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
        }
        $('#signatureUpload').val('');
        stopCamera();
        var bsModal = typeof bootstrap !== 'undefined' && bootstrap.Modal;
        if (bsModal) {
            var m = bootstrap.Modal.getInstance(modal);
            if (m) m.hide();
        } else {
            modal.style.display = 'none';
        }
    });

    function onModalClose() {
        stopCamera();
        if (typeof bootstrap === 'undefined' || !bootstrap.Modal) {
            modal.classList.remove('show');
            modal.style.display = 'none';
            var backdrop = document.getElementById('signatureCameraBackdrop');
            if (backdrop) backdrop.remove();
        }
    }

    if (closeBtn) closeBtn.addEventListener('click', onModalClose);
    modal.addEventListener('hidden.bs.modal', onModalClose);
    window.addEventListener('beforeunload', stopCamera);
}
function initCachetUpload() {
    $('#cachetUpload').on('change', function () {
        var file = this.files[0];
        if (file && file.type.indexOf('image') === 0) {
            cachetFile = file;
            cachetDataUrl = null;
            var reader = new FileReader();
            reader.onload = function (e) {
                $('#cachetPreviewImg').attr('src', e.target.result);
                $('#cachetPreview').show();
            };
            reader.readAsDataURL(file);
        }
    });
    $('#clearCachet').on('click', function () {
        cachetFile = null;
        cachetDataUrl = null;
        $('#cachetUpload').val('');
        $('#cachetPreview').hide();
    });
}
function initCachetCamera() {
    var btn = document.getElementById('cachetCameraBtn');
    var modal = document.getElementById('cachetCameraModal');
    var video = document.getElementById('cachetCameraVideo');
    var captureBtn = document.getElementById('cachetCameraCaptureBtn');
    var closeBtn = document.getElementById('cachetCameraModalClose');
    if (!btn || !modal || !video || !captureBtn) return;

    var stream = null;

    function stopCamera() {
        if (stream) {
            stream.getTracks().forEach(function (t) { t.stop(); });
            stream = null;
        }
        video.srcObject = null;
    }

    btn.addEventListener('click', function () {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            alert('Votre navigateur ne supporte pas l\'accès à la caméra.');
            return;
        }
        navigator.mediaDevices.getUserMedia({ video: true })
            .then(function (s) {
                stream = s;
                video.srcObject = stream;
                var bsModal = typeof bootstrap !== 'undefined' && bootstrap.Modal;
                if (bsModal) {
                    var m = bootstrap.Modal.getOrCreateInstance(modal);
                    m.show();
                } else {
                    modal.classList.add('show');
                    modal.style.display = 'block';
                    modal.setAttribute('aria-hidden', 'false');
                    var backdrop = document.createElement('div');
                    backdrop.className = 'modal-backdrop fade show';
                    backdrop.id = 'cachetCameraBackdrop';
                    document.body.appendChild(backdrop);
                }
            })
            .catch(function (err) {
                console.error('Erreur caméra:', err);
                alert('Impossible d\'accéder à la caméra. Vérifiez les autorisations.');
            });
    });

    captureBtn.addEventListener('click', function () {
        if (!video.srcObject || video.readyState < 2) return;
        var canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0);
        cachetDataUrl = canvas.toDataURL('image/png');
        cachetFile = null;
        $('#cachetPreviewImg').attr('src', cachetDataUrl);
        $('#cachetPreview').show();
        $('#cachetUpload').val('');
        stopCamera();
        var bsModal = typeof bootstrap !== 'undefined' && bootstrap.Modal;
        if (bsModal) {
            var m = bootstrap.Modal.getInstance(modal);
            if (m) m.hide();
        } else {
            modal.style.display = 'none';
        }
    });

    function onModalClose() {
        stopCamera();
        if (typeof bootstrap === 'undefined' || !bootstrap.Modal) {
            modal.classList.remove('show');
            modal.style.display = 'none';
            var backdrop = document.getElementById('cachetCameraBackdrop');
            if (backdrop) backdrop.remove();
        }
    }

    if (closeBtn) closeBtn.addEventListener('click', onModalClose);
    modal.addEventListener('hidden.bs.modal', onModalClose);
    window.addEventListener('beforeunload', stopCamera);
}
function initAutresEditor() {
    var toolbar = document.getElementById('autresToolbar');
    var editor = document.getElementById('autresEditor');
    var fontSize = document.getElementById('autresFontSize');
    var color = document.getElementById('autresColor');
    if (!toolbar || !editor) return;
    toolbar.querySelectorAll('[data-cmd]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            editor.focus();
            document.execCommand(btn.dataset.cmd, false, null);
        });
    });
    if (fontSize) {
        fontSize.addEventListener('change', function () {
            editor.focus();
            document.execCommand('fontSize', false, fontSize.value);
        });
    }
    if (color) {
        color.addEventListener('input', function () {
            editor.focus();
            document.execCommand('foreColor', false, color.value);
        });
    }
    editor.addEventListener('input', function () {
        document.getElementById('Autres').value = editor.innerHTML;
    });
}
var EditAct = function () {
    if (!validerChampsActivite()) return;
    var TableData = new FormData();
    collecterDonneesFormulaireActivite(TableData);

    $.ajax({
        type: "POST",
        url: "/CRUD/EditBoutique",
        data: TableData,
        contentType: false,
        processData: false,
        success: function (data) {
            if (data.success == true) {
                afficherMessage(data.message);
                GetDetailActivite();
            } else {
                $("#namedomain").siblings('span.erreur').html(data.message).css('display', 'block');
                setTimeout(function () {
                    $("#namedomain").siblings('span.erreur').css('display', 'none');
                }, 3500)

            }
        },
        error: function () {
            console.log("Erreur lors de l'envoi des données.");
        }
    });
}
function validerChampsActivite() {
    let isValid = true;

    const champs = [
        { id: "#Denomination", nom: "Denomination" },
        { id: "#Phone", nom: "Phone" },
        { id: "#Adresse", nom: "Address" },
        { id: "#namedomain", nom: "Domain name" }
    ];

    // Valider les champs de texte
    champs.forEach(c => {
        const val = $(c.id).val().trim();
        if (!val) {
            isValid = false;
            $(c.id).siblings("span.erreur").html(`${c.nom} OBLIGATORY`).show();
        } else {
            $(c.id).siblings("span.erreur").html("").hide();
        }
    });

    // Valider module
    if ($("#module").val() == 0) {
        isValid = false;
        $("#module").siblings("span.erreur").html("Mandatory module").show();
    } else {
        $("#module").siblings("span.erreur").html("").hide();
    }

    // Valider Pays
    /*if ($("#Pays").val() == 0) {
        isValid = false;
        $("#Pays").siblings("span.erreur").html("Pays obligatoire").show();
    } else {
        $("#Pays").siblings("span.erreur").html("").hide();
    }*/
    // Valider categoire
    if ($("#categorie").val() == 0) {
        isValid = false;
        $("#categorie").siblings("span.erreur").html("Mandatory category").show();
    } else {
        $("#categorie").siblings("span.erreur").html("").hide();
    }
    // Valider categoire
    if ($("#categorie").val() == 0) {
        isValid = false;
        $("#categorie").siblings("span.erreur").html("Mandatory category").show();
    } else {
        $("#categorie").siblings("span.erreur").html("").hide();
    }

    // Valider nom_prenom_signataire et signature (si les champs existent)
    if ($("#nom_prenom_signataire").length) {
        const nomSignataire = $("#nom_prenom_signataire").val ? $("#nom_prenom_signataire").val().trim() : "";
        if (!nomSignataire) {
            isValid = false;
            $("#nom_prenom_signataire").siblings("span.erreur").html("Name of person who signs invoices is required.").show();
        } else {
            $("#nom_prenom_signataire").siblings("span.erreur").html("").hide();
        }
    }
    // Valider image
    const input = document.querySelector('#profileUpload');
    const errorImg = document.getElementById('error_img');
    errorImg.textContent = "";

    if (input && input.files.length > 0) {
        const file = input.files[0];
        const tailleKo = file.size / 1024;
        const extension = file.name.split('.').pop().toLowerCase();

        if (tailleKo > 100) {
            isValid = false;
            errorImg.textContent = "The image size must not exceed 100 KB.";
            input.value = ""; // Reset input
        } else if (extension !== "png" && extension !== "jpg" && extension !== "jpeg") {
            isValid = false;
            errorImg.textContent = "Only PNG or JPG files are allowed.";
            input.value = ""; // Reset input
        } else {
            // Aperçu de l'image si valide
            const reader = new FileReader();
            reader.onload = function (e) {
                document.getElementById("profilePic").src = e.target.result;
            };
            reader.readAsDataURL(file);
        }

        // Nettoyage message après 2.5 sec
        setTimeout(() => { errorImg.textContent = ""; }, 2500);
    }

    return isValid;
}


function collecterDonneesFormulaireActivite(TableData) {
    TableData.append("etatImg1", etatImg1);
    TableData.append("Denomination", $("#Denomination").val());
    TableData.append("namedomain", $("#namedomain").val());
    TableData.append("categorie", $("#categorie").val());
    TableData.append("idPays", $("#Pays").val());
    TableData.append("choix_module", $("#module").val().join(";"));
    TableData.append("Adresse", $("#Adresse").val());
    TableData.append("email_recovery", $("#email_recovery").val());
    TableData.append("Phone", $("#Phone").val());
    TableData.append("Phone2", $("#Phone2").val());
    TableData.append("RegieCommer", $("#RegieCommer").val());
    TableData.append("NINEA", $("#NINEA").val());
    var autresEditor = document.getElementById('autresEditor');
    var autresVal = autresEditor ? autresEditor.innerHTML : $("#Autres").val();
    TableData.append("Autres", autresVal || "");
    TableData.append("facebook", $("#facebook").val());
    TableData.append("tiktok", $("#tiktok").val());
    TableData.append("instagram", $("#instagram").val());
    TableData.append("whatSapp", $("#whatSapp").val());
    TableData.append("twitter", $("#twitter").val());
    TableData.append("linkedin", $("#linkedin").val());
    TableData.append("youtube", $("#youtube").val());
    TableData.append("telegram", $("#telegram").val());
    TableData.append("pinterest", $("#pinterest").val());
    TableData.append("snapchat", $("#snapchat").val());
    TableData.append("bluesky", $("#bluesky").val());
    TableData.append("slack", $("#slack").val());
    if ($("#departement_facturation").length) TableData.append("departement_facturation", $("#departement_facturation").val() || "");
    if ($("#nom_prenom_signataire").length) TableData.append("nom_prenom_signataire", $("#nom_prenom_signataire").val() || "");

    var sigData = null;
    if (signatureDataUrl) {
        sigData = dataURLtoBlob(signatureDataUrl);
        if (sigData) TableData.append("signature_image", sigData, "signature.png");
    } else {
        var canvas = document.getElementById('signatureCanvas');
        if (canvas) {
            var ctx = canvas.getContext('2d');
            var imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            var hasPixels = false;
            for (var i = 0; i < imageData.data.length; i += 4) {
                if (imageData.data[i + 3] !== 0) { hasPixels = true; break; }
            }
            if (hasPixels) {
                var dataUrl = canvas.toDataURL('image/png');
                sigData = dataURLtoBlob(dataUrl);
                if (sigData) TableData.append("signature_image", sigData, "signature.png");
            }
        }
    }
    if (cachetFile) {
        TableData.append("cachet_image", cachetFile);
    } else if (cachetDataUrl) {
        var cachetBlob = dataURLtoBlob(cachetDataUrl);
        if (cachetBlob) TableData.append("cachet_image", cachetBlob, "cachet.png");
    }

    var profileInput = $("#profileUpload").get(0);
    if (profileInput && profileInput.files && profileInput.files[0]) TableData.append("ImageUpload_1", profileInput.files[0]);
}
function dataURLtoBlob(dataUrl) {
    var arr = dataUrl.split(','), mime = arr[0].match(/:(.*?);/)[1], bstr = atob(arr[1]), n = bstr.length, u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new Blob([u8arr], { type: mime });
}
function afficherMessage(message) {
    $('.alert_Param').removeClass("hide").addClass("show showAlert");
    $(".result_Param").html(`<font style="color: #ce8500;">${message}</font>`);
    setTimeout(() => {
        $('.alert_Param').addClass("hide").removeClass("show");
    }, 1000);
}
function openAddIframeAddGerant() {

    document.getElementById('titleProd').textContent = "Add User";
    $('#overlay').show();             // afficher l’overlay
    $('#editIframe').addClass('show');
    resetEmploye();
}
function openEditIframeEmployer(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;
    const cells = row.find("td");

    document.getElementById('titleProd').textContent = "Edit User";
    document.getElementById('telephone').disabled = true;
    // Remplissage des champs du formulaire
    $('#editId').val(cells.eq(0).text());
    $('#nomComplet').val(cells.eq(1).text());
    $('#telephone').val(cells.eq(2).text());
    $('#adresse').val(cells.eq(7).text());
    $('#email').val(cells.eq(8).text());
    $('#passwordUs').val(cells.eq(9).text());
    $('#confpassword').val(cells.eq(9).text());

    // Fonction utilitaire pour cocher/décocher les cases
    const setCheckboxState = (cellIndex, checkboxSelector) => {
        const isChecked = cells.eq(cellIndex).text().trim() === "✔";
        $(checkboxSelector).prop('checked', isChecked);
    };

    // Mise à jour des cases à cocher
    setCheckboxState(3, '#checkAjout');
    setCheckboxState(4, '#checkModifier');
    setCheckboxState(5, '#checkSupprimer');

    // Affichage de l'interface d'édition
    $('.erreur').text('');
    $('#overlay').show();
    $('#editIframe').addClass('show');
}
function SupIframeEmploye(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    $("#deleteClId").val(cells.eq(0).text());
    $("#deleteProdMsgCl").html("Do you want to delete User :<strong>" + cells.eq(1).text() + "</strong>");

    $('#overlay').show();             // afficher l’overlay
    $('#deleteProdModalEmp').addClass('show');
}
function fermerEditIframe() {
    $('#editIframe').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
}
function fermerSupIframeCl() {
    $('#deleteProdModalEmp').removeClass('show');
    $('#overlay').hide();             // cacher l’overlay
    document.getElementById('bloquerSupCl').textContent = "";
}
function OffIframeEmploye(btn) {
    const row = $(btn).closest("tr");
    ligneActive = row;

    const cells = row.find("td");
    var id = cells.eq(0).text();
    var textContentButton = btn.textContent;
    $.ajax({
        url: '/CRUD/OffGerant',
        method: 'POST',
        data: {
            idE: id,
            button: textContentButton
        },
        success: function (data) {
            $('.alert_Param').removeClass("hide").addClass("show showAlert");
            $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
            GetDetailActivite();
            setTimeout(function () {
                $('.alert_Param').addClass("hide").removeClass("show");
            }, 2500);
        },
        error: function () {
            console.log("Error during deletion");
        }
    });
}
function confirmDeleteCl() {
    const id = $('#deleteClId').val();

    document.getElementById('ouiSupCl').disabled = true;
    document.getElementById('nonSupCl').disabled = true;
    $.ajax({
        url: '/CRUD/DeleteGerant',
        method: 'POST',
        data: { idE: id },
        success: function (data) {
            document.getElementById('ouiSupCl').disabled = false;
            document.getElementById('nonSupCl').disabled = false;
            if (data.success == true) {
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                GetDetailActivite();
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
            console.log("Error during deletion");
        }
    });
}
function EnregistrerModifEmployer() {
    if (!validerChamps()) return;
    const objData = collecterDonneesFormulaire();
    document.getElementById('SaveEmploye').disabled = true;
    $.ajax({
        url: "/CRUD/gerant_insert",
        type: "POST",
        contentType: "application/json; charset=utf-8",
        data: JSON.stringify(objData),
        success: function (data) {
            document.getElementById('SaveEmploye').disabled = false;
            if (data.success == true) {
                GetDetailActivite();
                $('.alert_Param').removeClass("hide").addClass("show showAlert");
                $(".result_Param").html('<font style="color:#ce8500">' + data.message + '</font>');
                setTimeout(function () {
                    if ($("#editId").val() == "") {
                        resetEmploye();
                    } else {
                        fermerEditIframe();
                    }
                    $('.alert_Param').addClass("hide").removeClass("show");
                }, 2500)
            } else {
                $("#telephone").siblings('span.erreur').html(data.message).css('display', 'block');
            }
        },
        error: function () {
            console.log("Error sending data.");
        }
    });
}
function validerChamps() {
    let isValid = true;
    const champs = [
        { id: "#nomComplet", nom: "full name" },
        { id: "#telephone", nom: "Phone" },
        { id: "#passwordUs", nom: "password" },
        { id: "#adresse", nom: "Address" },
    ];
    champs.forEach(c => {
        const val = $(c.id).val().trim();
        if (!val) {
            isValid = false;
            $(c.id).siblings("span.erreur").html(`${c.nom} obligatoire`).show();
        } else {
            $(c.id).siblings("span.erreur").html("").hide();
        }
    });
    // Vérification mot de passe == confirmation
    const pass = $("#passwordUs").val();
    const confPass = $("#confpassword").val();
    if (pass !== confPass) {
        isValid = false;
        $("#confpassword").siblings("span.erreur").html("The passwords do not match").css('display', 'block');
    }
    const email = $("#email").val();
    if (email.trim() !== '') {
        var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            isValid = false;
            $("#email").siblings('span.erreur').html("Invalid email").css('display', 'block');
        }
    }
    return isValid;
}
function collecterDonneesFormulaire() {
    const $form = $(".form_padd");
    const getCheckbox = (selector) => {
        const $el = $form.find(selector);
        if (!$el.length || !$el.is(":visible")) return false;
        return $el.prop('checked');
    };
    return {
        code: $("#editId").val(),
        nom_completU: $("#nomComplet").val(),
        phoneUt: $("#telephone").val(),
        emailUt: $("#email").val(),
        passwordUt: $("#passwordUs").val(),
        adresseUt: $("#adresse").val(),
        ajouter: getCheckbox("#checkAjout"),
        modifier: getCheckbox("#checkModifier"),
        supprimer: getCheckbox("#checkSupprimer"),
    }
}
function resetEmploye() {
    $('#editId').val('');
    $('.erreur').text('');
    $('.input_focus').val('');
    document.getElementById('telephone').disabled = false;
}
function t(key) {
    // essaie de récupérer la langue courante depuis ton système existant
    const lang =
        window.currentLang ||
        (window.translator && window.translator.currentLang) ||
        'fr';

    const dict = (window.translations && window.translations[lang]) || {};
    return dict[key] || key; // fallback = la clé si pas trouvée
}

function GetDetailActivite() {
    $.ajax({
        url: '/CRUD/GetDetailActivite',
        method: 'GET',
        dataType: 'json',
        success: function (data) {
            // 2. Préparer les lignes du tableau employe
            if (Array.isArray(data.employer)) {
                const rows = data.employer.map(item => {
                    const renderCheckbox = (value) => {
                        const isChecked = value === true || value === "1" || value === 1 || value === "True" || value === "true";
                        const bgColor = isChecked ? "#d4edda" : "#f8d7da"; // vert clair ou rouge clair
                        const icon = isChecked ? "✔" : "✖";
                        return `<span style="display:inline-block;width:25px;height:25px;line-height:25px;text-align:center;background:${bgColor};border:1px solid #ccc;border-radius:4px;user-select:none">${icon}</span>`;
                    };

                    const isActif = item.statut == "1";
                    const titreEtat = isActif ? t("action.deactivate") : t("action.activate");

                    return `
                        <tr>
                            <td hidden>${item.idAUt}</td>
                            <td>${item.nom_completU}</td>
                            <td>${item.phoneUt}</td>
                            <td style="text-align:center">${renderCheckbox(item.droitAjout)}</td>
                            <td style="text-align:center">${renderCheckbox(item.droitEdition)}</td>
                            <td style="text-align:center">${renderCheckbox(item.droitSupprimer)}</td>
                            <td style='text-align:center;width:6%'>
                                <button class='buttonAct edit'
                                        onclick="openEditIframeEmployer(this)"
                                        id="EditProdEmploye"
                                        title="${t("action.edit")} ${item.nom_completU}">
                                    <i class="fa-solid fa-pencil" style="color:#fff"></i>
                                </button>
                                <button class='buttonAct offEmployer'
                                        onclick="OffIframeEmploye(this)"
                                        id="OffProdEmployer"
                                        title="${titreEtat} ${item.nom_completU}">
                                    ${titreEtat}
                                </button>
                                <button class='buttonAct sup'
                                        onclick="SupIframeEmploye(this)"
                                        id="SupProdEmploye"
                                        title="${t("action.delete")} ${item.nom_completU}">
                                    <i class="fa-solid fa-trash" style="color:#fff"></i>
                                </button>
                            </td>
                            <td hidden>${item.adresseUt}</td>
                            <td hidden>${item.email}</td>
                            <td hidden>${item.password}</td>
                        </tr>
                    `;
                });

                populateTable('#listEmploye', null, rows);
            } else {
                console.warn('Unexpected data format', data);
            }

            // 1. Remplir Pays
            const $selectPays = $('#Pays');
            const $selectmodule = $('#module');

            // ✅ placeholder traduit
            populateSelect($selectPays, t("select.country"), data.pays, 'IdPays', 'NomPays');
            $("#Pays").val(29).trigger('change');
            $("#Pays").prop('disabled', true);

            populateSelect($selectmodule, null, data.module, 'IdModule', 'NomModule');

            let allValues = $('#module option').map(function () {
                return $(this).val();
            }).get();

            //activite
            for (var i = 0; i < data.activite.length; i++) {
                var item = data.activite[i];
                $("#Denomination").val(item.Denomination);
                $("#Phone").val(item.Phone);
                $("#Phone2").val(item.Phone2);
                $("#RegieCommer").val(item.RegieCommer);
                $("#NINEA").val(item.NINEA);
                $("#Adresse").val(item.Adresse);
                $("#email_recovery").val(item.email_recovery || "");
                var autresEditor = document.getElementById('autresEditor');
                var autresVal = item.Autres || "";
                if (autresEditor) {
                    autresEditor.innerHTML = autresVal;
                }
                $("#Autres").val(autresVal);
                $("#categorie").val(item.categorie);
                $("#namedomain").val(item.shopSubdomain);

                $("#facebook").val(item.facebook == "#" ? "" : item.facebook);
                $("#tiktok").val(item.tiktok == "#" ? "" : item.tiktok);
                $("#instagram").val(item.instagram == "#" ? "" : item.instagram);
                $("#whatSapp").val(item.whatSapp == "#" ? "" : item.whatSapp);
                $("#twitter").val(item.twitter == "#" ? "" : (item.twitter || ""));
                $("#linkedin").val(item.linkedin == "#" ? "" : (item.linkedin || ""));
                $("#youtube").val(item.youtube == "#" ? "" : (item.youtube || ""));
                $("#telegram").val(item.telegram == "#" ? "" : (item.telegram || ""));
                $("#pinterest").val(item.pinterest == "#" ? "" : (item.pinterest || ""));
                $("#snapchat").val(item.snapchat == "#" ? "" : (item.snapchat || ""));
                $("#bluesky").val(item.bluesky == "#" ? "" : (item.bluesky || ""));
                $("#slack").val(item.slack == "#" ? "" : (item.slack || ""));

                $("#departement_facturation").val(item.departement_facturation || "");
                $("#nom_prenom_signataire").val(item.nom_prenom_signataire || "");
                if (item.signature_image) {
                    signatureDataUrl = item.signature_image;
                    $("#signaturePreviewImg").attr("src", item.signature_image);
                    $("#signaturePreview").show();
                } else {
                    signatureDataUrl = null;
                    $("#signaturePreview").hide();
                    var canvas = document.getElementById('signatureCanvas');
                    if (canvas) { var ctx = canvas.getContext('2d'); ctx.clearRect(0, 0, canvas.width, canvas.height); }
                }
                if (item.cachet_image) {
                    cachetDataUrl = item.cachet_image;
                    cachetFile = null;
                    $("#cachetPreviewImg").attr("src", item.cachet_image);
                    $("#cachetPreview").show();
                } else {
                    $("#cachetPreview").hide();
                    cachetFile = null;
                    cachetDataUrl = null;
                }

                $("#Pays").val(item.idPays).trigger('change');

                if (!item.logo) {
                    $("#profilePic").attr("src", "../../images/smartApp.png");
                } else {
                    $("#profilePic").attr("src", item.logo);
                }

                // modules sélectionnés
                let selectedModules = item.choix_module ? item.choix_module.split(';') : [];
                let availableOptions = $('#module option').map(function () {
                    return $(this).val();
                }).get();
                let validModules = selectedModules.filter(id => availableOptions.includes(id));
                $('#module').val(validModules).trigger('change');
            }
        },
        error: function (xhr, status, error) {
            console.error('Error retrieving users :', error);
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
            lengthMenu: "Display _MENU_ entries",
            emptyTable: "No items found",
            info: "Displaying _START_ to _END_ of _TOTAL_ entries",
            loadingRecords: "Loading...",
            processing: "In progress...",
            search: '<i class="fa fa-search" aria-hidden="true"></i>',
            searchPlaceholder: "Searching...",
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
function openConfirmModal(type) {
    resetType = type;
    const dateRange = document.getElementById("dateRange");
    let message = '';
    if (type === 'ResetVente') {
        dateRange.style.display = 'block';
    } else if (type === 'ResetAchat') {
        dateRange.style.display = 'block';
    } else {
        dateRange.style.display = 'none';
    }
    // Remet le checkbox coché et les dates désactivées à l'ouverture
    document.getElementById("resetAll").checked = true;
    toggleDateInputs();
    if (type === 'ResetVente') {
        dateRange.style.display = 'block';
        message = `
                                        <h5 class="text-danger font-weight-bold">⚠️ Deletion of all sales & purchases</h5>
                                        <ul class="mb-2">
                                            <li>All Sales <strong>& Purchase Invoices</strong></li>
                                            <li><strong>Transaction history</strong></li>
                                            <li><strong>The associated customer and supplier data</strong></li>
                                        </ul>
                                        <p class="text-danger font-weight-bold">⚠️ This action is <u>IRREVERSIBLE</u> !</p>
                                    `;
    } else if (type === 'ResetAchat') {
        dateRange.style.display = 'block';
        message = `
                                        <h5 class="text-danger font-weight-bold">⚠️ Cancellation of all purchases</h5>
                                        <ul class="mb-2">
                                            <li><strong>All purchase invoices</strong></li>
                                            <li>The <strong>supply history</strong></li>
                                            <li><strong>Supplier data</strong></li>
                                            <li><strong>Stock movements</strong></li>
                                        </ul>
                                        <p class="text-danger font-weight-bold">⚠️ This action is <u>IRREVERSIBLE</u> !</p>
                                    `;
    } else if (type === 'ResetArticle') {
        dateRange.style.display = 'none';
        message = `
                                        <h5 class="text-danger font-weight-bold">⚠️ Deletion of all articles</h5>
                                        <ul class="mb-2">
                                            <li>All the <strong>products in the catalog</strong></li>
                                            <li><strong>Stock information</strong></li>
                                            <li><strong>Prices and references</strong></li>
                                        </ul>
                                        <p class="text-danger font-weight-bold">⚠️ This action is <u>IRREVERSIBLE</u> !</p>
                                    `;
    }

    document.getElementById("resetMessage").innerHTML = message;
    $("#resetModal").modal("show");
    $("#overlay").show();
}
function closeRestVenteAchat() {
    $("#overlay").hide();
    const modalEl = document.getElementById('resetModal');
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.hide();
    //$("#resetModal").hide();
}

function isValidYear(dateStr) {
    const year = dateStr.split('-')[0];
    return year.length === 4 && !isNaN(year);
}

function showErreur(selector, message) {
    $(selector).siblings('span.erreur').show().html(message);
}

function hideErreur(selector) {
    $(selector).siblings('span.erreur').hide();
}

function executeReset() {
    const dateStart = document.getElementById("dateStart").value;
    const dateEnd = document.getElementById("dateEnd").value;
    const resetAll = document.getElementById("resetAll").checked;

    // Vérification des dates si resetAll décoché
    if (!resetAll) {
        if (!dateStart || !dateEnd) {
            document.getElementById('erreurDate').textContent = "Please enter the start and end dates.";
            return;
        } else {
            document.getElementById('erreurDate').textContent = "";
        }

        if (!isValidYear(dateStart)) {
            showErreur("#dateStart", "Revoir l'année.");
            return;
        } else {
            hideErreur("#dateStart");
        }

        if (!isValidYear(dateEnd)) {
            showErreur("#dateEnd", "Revoir l'année.");
            return;
        } else {
            hideErreur("#dateEnd");
        }

        const start = new Date(dateStart);
        const end = new Date(dateEnd);
        if (end < start) {
            document.getElementById('erreurDate').textContent = "The end date must be greater than or equal to the start date..";
            return;
        }
    }

    // Désactiver les boutons pour éviter les doubles clics
    document.getElementById('ouiSup').disabled = true;
    document.getElementById('nonSup').disabled = true;
    showLoader();
    $.ajax({
        url: '/Home/ResetData',
        method: 'POST',
        data: {
            typeReset: resetType,
            dateStart: dateStart,
            dateEnd: dateEnd,
            resetAll: resetAll
        },
        success: function (response) {
            hideLoader(); // Cache le loader à la fin
            document.getElementById('ouiSup').disabled = false;
            document.getElementById('nonSup').disabled = false;
            $('#overlay').hide();
            if (response.success) {
                $.notify("Suppression effectuée avec succès !", {
                    globalPosition: "top center",
                    className: "success"
                });
                $("#resetModal").modal("hide");
            }
        },
        error: function () {
            alert("Erreur lors de la suppression.");
            document.getElementById('ouiSup').disabled = false;
            document.getElementById('nonSup').disabled = false;
        }
    });
}


function toggleDateInputs() {
    $('.input_focus').siblings('span.erreur').hide();
    $('#dateStart').val('').attr('type', 'text').attr('type', 'date');
    $('#dateEnd').val('').attr('type', 'text').attr('type', 'date');
    document.getElementById('erreurDate').textContent = "";
    const isChecked = document.getElementById("resetAll").checked;
    const dateStart = document.getElementById("dateStart");
    const dateEnd = document.getElementById("dateEnd");

    if (isChecked) {
        dateStart.disabled = true;
        dateEnd.disabled = true;
        dateStart.required = false;
        dateEnd.required = false;
    } else {
        dateStart.disabled = false;
        dateEnd.disabled = false;
        dateStart.required = true;
        dateEnd.required = true;
    }
}
let percent = 0;
let interval;
let estimationMs = 4000; // temps estimé (ex. : 4 secondes = 4000 ms)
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