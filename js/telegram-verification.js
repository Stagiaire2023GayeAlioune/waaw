$(document).ready(function () {
    let currentPhone = '';
    let resendTimer = null;

    // Formater le numéro de téléphone
    $('#telegramPhone').on('input', function () {
        let value = $(this).val().replace(/\s+/g, '');
        if (!value.startsWith('+')) {
            value = '+' + value;
        }
        $(this).val(value);
    });

    // Envoyer le code de vérification
    $('#btnSendCode').click(function () {
        sendVerificationCode();
    });

    // Renvoyer le code
    $('#btnResendCode').click(function () {
        sendVerificationCode();
    });

    // Vérifier le code
    $('#btnVerifyCode').click(function () {
        verifyCode();
    });

    // Permettre la vérification avec la touche Entrée
    $('#verificationCode').keypress(function (e) {
        if (e.which === 13) {
            verifyCode();
        }
    });
    function sendVerificationCode() {
        const phone = $('#telegramPhone').val().trim();

        if (!phone) {
            showError('Veuillez entrer un numéro de téléphone');
            return;
        }

        if (!phone.startsWith('+') || phone.length < 10) {
            showError('Numéro de téléphone invalide. Format: +code pays + numéro');
            return;
        }

        currentPhone = phone;
        const $btn = $('#btnSendCode, #btnResendCode');
        setButtonLoading($btn, true);
        hideMessages();

        $.ajax({
            url: '/Telegram/SendCodeTelegram',
            type: 'POST',
            contentType: 'application/json',
            data: JSON.stringify({ phoneNumber: phone }),
            success: function (response) {
                if (response.success) {
                    $('#phoneSection').addClass('d-none');
                    $('#codeSection').removeClass('d-none');
                    startResendTimer();
                }
                else if (response.notRegistered) {
                    // Afficher les instructions d'enregistrement
                    showRegistrationInstructions(response.botUsername);
                }
                else {
                    showError(response.message || 'Erreur lors de l\'envoi du code');
                }
            },
            error: function (xhr) {
                let message = 'Erreur de connexion au serveur';
                if (xhr.responseJSON && xhr.responseJSON.message) {
                    message = xhr.responseJSON.message;
                }
                showError(message);
            },
            complete: function () {
                setButtonLoading($btn, false);
            }
        });
    }
    function showRegistrationInstructions(botUsername) {
        const instructions = `
        <div class="alert alert-warning">
            <h5><i class="bi bi-exclamation-triangle"></i> Enregistrement requis</h5>
            <p>Ce numéro n'est pas encore enregistré sur notre bot Telegram.</p>
            <ol class="mb-3">
                <li>Ouvrez <strong>Telegram</strong></li>
                <li>Cherchez <strong>@${botUsername}</strong></li>
                <li>Cliquez sur <strong>START</strong></li>
                <li>Partagez votre <strong>numéro de téléphone</strong></li>
                <li>Revenez ici et réessayez</li>
            </ol>
            <a href="https://t.me/${botUsername}" target="_blank" class="btn btn-primary btn-sm">
                <i class="bi bi-telegram"></i> Ouvrir le bot Telegram
            </a>
        </div>
    `;

        $('#errorMessage').html(instructions).removeClass('d-none');
    }
    function verifyCode() {
        const code = $('#verificationCode').val().trim();

        if (!code || code.length !== 6) {
            showError('Veuillez entrer le code à 6 chiffres');
            return;
        }

        const $btn = $('#btnVerifyCode');
        setButtonLoading($btn, true);
        hideMessages();

        $.ajax({
            url: '/Telegram/VerifyTelegramCode',
            type: 'POST',
            contentType: 'application/json',
            data: JSON.stringify({
                phoneNumber: currentPhone,
                code: code
            }),
            success: function (response) {
                if (response.success) {
                    showSuccess('✓ Vérification réussie !');
                    setTimeout(function () {
                        // Rediriger ou effectuer une action
                        window.location.href = response.redirectUrl || '/Telegram/Dashboard';
                    }, 1500);
                } else {
                    showError(response.message || 'Code invalide ou expiré');
                    $('#verificationCode').val('').focus();
                }
            },
            error: function (xhr) {
                let message = 'Erreur de vérification';
                if (xhr.responseJSON && xhr.responseJSON.message) {
                    message = xhr.responseJSON.message;
                }
                showError(message);
            },
            complete: function () {
                setButtonLoading($btn, false);
            }
        });
    }

    function startResendTimer() {
        let seconds = 60;
        const $resendBtn = $('#btnResendCode');
        $resendBtn.prop('disabled', true);

        resendTimer = setInterval(function () {
            seconds--;
            $resendBtn.text(`Renvoyer le code (${seconds}s)`);

            if (seconds <= 0) {
                clearInterval(resendTimer);
                $resendBtn.text('Renvoyer le code').prop('disabled', false);
            }
        }, 1000);
    }

    function setButtonLoading($btn, isLoading) {
        if (isLoading) {
            $btn.prop('disabled', true);
            $btn.find('.btn-text').addClass('d-none');
            $btn.find('.spinner-border').removeClass('d-none');
        } else {
            $btn.prop('disabled', false);
            $btn.find('.btn-text').removeClass('d-none');
            $btn.find('.spinner-border').addClass('d-none');
        }
    }

    function showError(message) {
        $('#errorMessage').text(message).removeClass('d-none');
        setTimeout(() => $('#errorMessage').addClass('d-none'), 5000);
    }

    function showSuccess(message) {
        $('#successMessage').text(message).removeClass('d-none');
    }

    function hideMessages() {
        $('#errorMessage, #successMessage').addClass('d-none');
    }
});