$(function () {
    $('.input_focus').keyup(function () {
        document.getElementById('erreur_authentif').textContent = "";
        $(this).siblings('span.erreur').hide();
    })
    const togglePassword = document.querySelector('#toggle_password');
    const password = document.querySelector('#passwordUs');
    const confirm_password = document.querySelector('#confpassword');
    togglePassword.addEventListener('click', function (e) {
        const type = password.getAttribute('type') === 'password' ? 'text' : 'password';
        password.setAttribute('type', type);
        confirm_password.setAttribute('type', type);
        this.classList.toggle('fa-eye-slash');
    });
})
function SeConnecter() {
    var isAllValid = true;
    var login = $("#login").val().trim();
    var password = $("#password").val().trim();
    if (!login || !password) {
        isAllValid = false;
        document.getElementById('erreur_authentif').textContent = "Tous les champs doivent être remplis.";
        setTimeout(function () {
            document.getElementById('erreur_authentif').textContent = "";
        }, 2500)
    }
    if (isAllValid) {
        const objData = {
            login: login,
            password: password,
        }
        $.ajax({
            url: "/CRUD/login",
            type: "POST",
            contentType: "application/json; charset=utf-8",
            data: JSON.stringify(objData),
            success: function (data) {
                switch (data.success) {
                    case true:
                        window.location.href = data.redirectUrl;
                        break;
                    default:
                        $("#erreur_authentif").hide().html(data.message).fadeIn('slow');
                        break;
                }
            }
        })
    }
}
function addPart() {
    if (!validerChamps()) return;
    const objData = collecterDonneesFormulaire();
    document.getElementById('addPart').disabled = true;
    $.ajax({
        url: "/CRUD/ajoutPartenaire",
        type: "POST",
        contentType: "application/json; charset=utf-8",
        data: JSON.stringify(objData),
        success: function (data) {
            document.getElementById('addPart').disabled = false;
            if (data.success == true) {
                reset();
                window.location.href = data.redirectUrl;
            } else {
                if (data.message == "Cet email est déjà utilisé.") {
                    $("#email").siblings('span.erreur').html(data.message).css('display', 'block');
                } else {
                    $("#telephone").siblings('span.erreur').html(data.message).css('display', 'block');
                }
            }
        },
        error: function () {
            //alert("Erreur lors de l'envoi des données.");
        }
    });
}
function validerChamps() {
    let isValid = true;
    const champs = [
        { id: "#prenom", nom: "Last name" },
        { id: "#nom", nom: "First" },
        { id: "#telephone", nom: "Phone" },
        { id: "#passwordUs", nom: "Password" },
        { id: "#adresse", nom: "Address" },
    ];
    champs.forEach(c => {
        const val = $(c.id).val().trim();
        if (!val) {
            isValid = false;
            $(c.id).siblings("span.erreur").html(`${c.nom} required`).show();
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
            $("#email").siblings('span.erreur').html("Invalid Email").css('display', 'block');
        }
    }
    return isValid;
}
function collecterDonneesFormulaire() {
    return {
        nom_completU: $("#prenom").val() + " " + $("#nom").val(),
        phoneUt: $("#telephone").val().replace(/\s/g, ''),
        emailUt: $("#email").val(),
        passwordUt: $("#passwordUs").val(),
        adresseUt: $("#adresse").val(),
    }
}
function reset() {
    $("#prenom").val('');
    $("#nom").val('');
    $("#telephone").val('');
    $("#email").val('');
    $("#passwordUs").val('');
    $("#confpassword").val('');
    $("#adresse").val('');
    $('.input_focus').siblings('span.erreur').hide();
}

