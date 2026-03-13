let botUsername = '@ViewBag.BotUsername' || '@votre_bot';
let checkInterval = null;
let attemptCount = 0;
let countdownTimer = null;
let countdownSeconds = 60;

$(document).ready(function () {
    // Charger le bot username depuis le serveur
    loadBotUsername();

    // Événements
    $('#btnStartVerification').click(startVerification);
    $('#btnCheckNow').click(() => checkRegistration(false));

    // Format du numéro
    $('#phoneNumber').on('input', function () {
        let value = $(this).val().replace(/\s+/g, '');
        if (value && !value.startsWith('+')) {
            value = '+' + value;
        }
        $(this).val(value);
    });
});

function loadBotUsername() {
    $.get('/Telegram/GetBotInfo', function (data) {
        if (data.success) {
            botUsername = data.username;
            $('#botUsernameDisplay, #botUsernameInline').text(botUsername);
            $('#openTelegramBtn').attr('href', 'https://t.me/' + botUsername);
            generateQRCode();
        }
    });
}

function generateQRCode() {
    $('#qrCode').empty();
    new QRCode(document.getElementById("qrCode"), {
        text: `https://t.me/${botUsername.replace('@', '')}`,
        width: 200,
        height: 200,
        colorDark: "#0088cc",
        colorLight: "#ffffff",
        correctLevel: QRCode.CorrectLevel.H
    });
}

function startVerification() {
    const phone = $('#phoneNumber').val().trim();

    if (!phone) {
        alert('Veuillez entrer votre numéro de téléphone');
        return;
    }

    if (!phone.startsWith('+') || phone.length < 10) {
        alert('Format invalide. Exemple: +221771234567');
        return;
    }

    // Transition vers la section de vérification
    $('#instructionsSection').fadeOut(300, function () {
        $('#verificationSection').fadeIn(300);
        updateStep(2);
    });

    // Démarrer la vérification automatique
    startAutoCheck();
}

function startAutoCheck() {
    attemptCount = 0;
    countdownSeconds = 60;

    // Timer de compte à rebours
    countdownTimer = setInterval(function () {
        countdownSeconds--;
        $('#countdown').text(countdownSeconds);
        if (countdownSeconds <= 0) {
            countdownSeconds = 60;
        }
    }, 1000);

    // Vérification automatique toutes les 3 secondes
    checkInterval = setInterval(function () {
        attemptCount++;
        $('#attemptCount').text(attemptCount);

        if (attemptCount > 20) {
            clearInterval(checkInterval);
            clearInterval(countdownTimer);
            updateStatus('timeout');
            return;
        }

        checkRegistration(true);
    }, 3000);
}

function checkRegistration(silent) {
    const phone = $('#phoneNumber').val().trim();

    $.ajax({
        url: '/Telegram/CheckUserRegistration',
        type: 'POST',
        contentType: 'application/json',
        data: JSON.stringify({ phoneNumber: phone }),
        success: function (response) {
            if (response.success && response.isRegistered) {
                // Arrêter la vérification
                clearInterval(checkInterval);
                clearInterval(countdownTimer);

                // Afficher le succès
                showSuccess(response.userInfo);
            } else if (!silent) {
                updateStatus('not-found');
            }
        },
        error: function () {
            if (!silent) {
                updateStatus('error');
            }
        }
    });
}

function showSuccess(userInfo) {
    updateStep(3);

    $('#registeredPhone').text(userInfo.phoneNumber);
    $('#registeredChatId').text(userInfo.chatId);
    $('#registrationDate').text(new Date().toLocaleString('fr-FR'));

    $('#verificationSection').fadeOut(300, function () {
        $('#successSection').fadeIn(300);
    });
}

function updateStatus(status) {
    const $statusBox = $('#statusBox');

    switch (status) {
        case 'checking':
            $statusBox.removeClass().addClass('verification-status status-checking');
            $statusBox.html(`
                        <div class="spinner-custom me-2"></div>
                        <strong>Vérification en cours</strong>
                        <span class="loading-dots"></span>
                    `);
            break;

        case 'not-found':
            $statusBox.removeClass().addClass('verification-status status-pending');
            $statusBox.html(`
                        <i class="bi bi-hourglass-split me-2"></i>
                        <strong>En attente...</strong>
                        <p class="mb-0 mt-2 small">
                            Assurez-vous d'avoir partagé votre numéro sur Telegram
                        </p>
                    `);
            break;

        case 'timeout':
            $statusBox.removeClass().addClass('verification-status alert-warning');
            $statusBox.html(`
                        <i class="bi bi-clock-history me-2"></i>
                        <strong>Temps écoulé</strong>
                        <p class="mb-0 mt-2 small">
                            Vérifiez que vous avez bien suivi les étapes, puis cliquez sur "Vérifier maintenant"
                        </p>
                    `);
            break;

        case 'error':
            $statusBox.removeClass().addClass('verification-status alert-danger');
            $statusBox.html(`
                        <i class="bi bi-exclamation-triangle me-2"></i>
                        <strong>Erreur</strong>
                        <p class="mb-0 mt-2 small">Une erreur est survenue. Réessayez.</p>
                    `);
            break;
    }
}

function updateStep(stepNumber) {
    $('.step').removeClass('active completed');

    for (let i = 1; i <= 3; i++) {
        if (i < stepNumber) {
            $(`#step${i}`).addClass('completed');
        } else if (i === stepNumber) {
            $(`#step${i}`).addClass('active');
        }
    }
}

function copyBotUsername() {
    navigator.clipboard.writeText(botUsername).then(() => {
        alert('Username copié : ' + botUsername);
    });
}

function goBackToInstructions() {
    clearInterval(checkInterval);
    clearInterval(countdownTimer);

    $('#verificationSection').fadeOut(300, function () {
        $('#instructionsSection').fadeIn(300);
        updateStep(1);
    });
}

// Animation des points de chargement
setInterval(function () {
    $('.loading-dots').text(dots => {
        const current = dots.length;
        return current >= 3 ? '' : dots + '.';
    });
}, 500);