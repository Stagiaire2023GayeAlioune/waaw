$(document).ready(function () {
    let currentPhone = '';
    let botUsername = '';
    let resendTimer = null;
    let codeExpiryTimer = null;
    let registrationCheckInterval = null;

    // Configuration
    const CONFIG = {
        resendDelay: 60, // secondes
        codeExpiry: 600, // 10 minutes
        checkInterval: 3000 // 3 secondes
    };

    // Formater le numéro de téléphone
    $('#telegramPhone').on('input', function () {
        let value = $(this).val().replace(/\s+/g, '');
        if (value && !value.startsWith('+')) {
            value = '+' + value;
        }
        $(this).val(value);
    });

    // Auto-focus sur le champ de code
    $('#verificationCode').on('input', function () {
        let value = $(this).val().replace(/\D/g, ''); // Que des chiffres
        $(this).val(value);

        // Vérifier automatiquement si 6 chiffres
        if (value.length === 6) {
            setTimeout(() => verifyCode(), 300);
        }
    });

    // Envoyer le code
    $('#btnSendCode').click(function () {
        sendVerificationCode();
    });

    // Vérifier l'enregistrement
    $('#btnCheckRegistration').click(function () {
        checkRegistrationStatus();
    });

    // Vérifier le code
    $('#btnVerifyCode').click(function () {
        verifyCode();
    });

    // Renvoyer le code
    $('#btnResendCode').click(function () {
        resendCode();
    });

    // Touche Entrée pour vérifier
    $('#verificationCode').keypress(function (e) {
        if (e.which === 13) {
            verifyCode();
        }
    });

    function sendVerificationCode() {
        const phone = $('#telegramPhone').val().trim();

        // Validation
        if (!phone) {
            showError('Veuillez entrer un numéro de téléphone');
            return;
        }

        if (!phone.startsWith('+') || phone.length < 10) {
            showError('Format invalide. Exemple: +221771234567');
            return;
        }

        currentPhone = phone;
        const $btn = $('#btnSendCode');
        setButtonLoading($btn, true);
        hideMessages();

        $.ajax({
            url: '/Telegram/SendCodeTelegram',
            type: 'POST',
            contentType: 'application/json',
            data: JSON.stringify({ phoneNumber: phone }),
            success: function (response) {
                if (response.success) {
                    // Code envoyé avec succès
                    transitionToCodeSection();
                }
                else if (response.notRegistered) {
                    // Montrer les instructions d'enregistrement
                    showRegistrationInstructions(response.botUsername);
                }
                else {
                    showError(response.message || 'Erreur lors de l\'envoi');
                }
            },
            error: function (xhr) {
                handleAjaxError(xhr);
            },
            complete: function () {
                setButtonLoading($btn, false);
            }
        });
    }

    function showRegistrationInstructions(username) {
        botUsername = username || 'votre_bot';

        // Mettre à jour les étapes
        updateSteps(2);

        // Mettre à jour le username du bot
        $('#botUsername').text('@' + botUsername);

        // Générer le QR code
        generateQRCode(botUsername);

        // Configurer le lien d'ouverture Telegram
        $('#openTelegramBtn').attr('href', `https://t.me/${botUsername}`);

        // Transition vers la section d'enregistrement
        $('#phoneSection').fadeOut(300, function () {
            $('#registrationSection').fadeIn(300);
        });

        // Démarrer la vérification automatique
        startRegistrationCheck();
    }

    function generateQRCode(username) {
        $('#qrCode').empty();

        new QRCode(document.getElementById("qrCode"), {
            text: `https://t.me/${username}`,
            width: 200,
            height: 200,
            colorDark: "#0088cc",
            colorLight: "#ffffff",
            correctLevel: QRCode.CorrectLevel.H
        });
    }

    function startRegistrationCheck() {
        let attempts = 0;
        const maxAttempts = 40; // 2 minutes max (40 x 3 secondes)

        registrationCheckInterval = setInterval(function () {
            attempts++;

            if (attempts > maxAttempts) {
                clearInterval(registrationCheckInterval);
                showRegistrationStatus('timeout',
                    'Délai dépassé. Cliquez sur "Vérifier l\'enregistrement" quand vous êtes prêt.');
                return;
            }

            checkRegistrationStatus(true);
        }, CONFIG.checkInterval);
    }

    function checkRegistrationStatus(silent = false) {
        if (!silent) {
            const $btn = $('#btnCheckRegistration');
            setButtonLoading($btn, true);
        }

        $.ajax({
            url: '/Telegram/CheckRegistration',
            type: 'POST',
            contentType: 'application/json',
            data: JSON.stringify({ phoneNumber: currentPhone }),
            success: function (response) {
                if (response.isRegistered) {
                    // Arrêter la vérification automatique
                    if (registrationCheckInterval) {
                        clearInterval(registrationCheckInterval);
                    }

                    // Montrer le succès
                    showRegistrationStatus('success',
                        '✅ Enregistrement détecté ! Envoi du code...');

                    // Envoyer automatiquement le code
                    setTimeout(() => sendVerificationCode(), 1500);
                }
                else if (!silent) {
                    showRegistrationStatus('warning',
                        '⚠️ Pas encore enregistré. Suivez les étapes ci-dessus.');
                }
            },
            error: function (xhr) {
                if (!silent) {
                    handleAjaxError(xhr);
                }
            },
            complete: function () {
                if (!silent) {
                    const $btn = $('#btnCheckRegistration');
                    setButtonLoading($btn, false);
                }
            }
        });
    }

    function showRegistrationStatus(type, message) {
        const alertClass = {
            'success': 'alert-success',
            'warning': 'alert-warning',
            'timeout': 'alert-info'
        }[type] || 'alert-info';

        const html = `<div class="alert ${alertClass} animate__animated animate__fadeIn">
                        ${message}
                      </div>`;

        $('#registrationStatus').html(html);
    }

    function transitionToCodeSection() {
        // Arrêter la vérification automatique si active
        if (registrationCheckInterval) {
            clearInterval(registrationCheckInterval);
        }

        // Mettre à jour les étapes
        updateSteps(3);

        // Transition
        $('#phoneSection, #registrationSection').fadeOut(300, function () {
            $('#codeSection').fadeIn(300, function () {
                $('#verificationCode').focus();
            });
        });

        // Démarrer les timers
        startResendTimer();
        startCodeExpiryTimer();
    }

    function verifyCode() {
        const code = $('#verificationCode').val().trim();

        if (!code || code.length !== 6) {
            showError('Code à 6 chiffres requis');
            $('#verificationCode').addClass('is-invalid');
            return;
        }

        $('#verificationCode').removeClass('is-invalid');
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
                    // Arrêter les timers
                    clearTimers();

                    // Mettre à jour les étapes
                    updateSteps(4);

                    // Montrer le succès
                    showSuccess('✅ Vérification réussie !');

                    // Redirection
                    setTimeout(function () {
                        window.location.href = response.redirectUrl || '/Home/Dashboard';
                    }, 1500);
                } else {
                    showError(response.message || 'Code invalide');
                    $('#verificationCode').val('').focus().addClass('is-invalid');

                    // Animation de shake
                    $('#verificationCode').addClass('animate__animated animate__shakeX');
                    setTimeout(() => {
                        $('#verificationCode').removeClass('animate__animated animate__shakeX');
                    }, 1000);
                }
            },
            error: function (xhr) {
                handleAjaxError(xhr);
            },
            complete: function () {
                setButtonLoading($btn, false);
            }
        });
    }

    function resendCode() {
        sendVerificationCode();
    }

    function startResendTimer() {
        let seconds = CONFIG.resendDelay;
        const $resendBtn = $('#btnResendCode');
        $resendBtn.prop('disabled', true);

        resendTimer = setInterval(function () {
            seconds--;
            $('#resendText').html(`Renvoyer le code (<span class="fw-bold">${seconds}s</span>)`);

            if (seconds <= 0) {
                clearInterval(resendTimer);
                $resendBtn.prop('disabled', false);
                $('#resendText').html('<i class="bi bi-arrow-repeat me-1"></i> Renvoyer le code');
            }
        }, 1000);
    }

    function startCodeExpiryTimer() {
        let seconds = CONFIG.codeExpiry;

        codeExpiryTimer = setInterval(function () {
            seconds--;
            const minutes = Math.floor(seconds / 60);
            const secs = seconds % 60;
            $('#timeRemaining').text(`${minutes}:${secs.toString().padStart(2, '0')}`);

            if (seconds <= 0) {
                clearInterval(codeExpiryTimer);
                showError('Code expiré. Demandez un nouveau code.');
                $('#btnVerifyCode').prop('disabled', true);
            }
        }, 1000);
    }

    function clearTimers() {
        if (resendTimer) clearInterval(resendTimer);
        if (codeExpiryTimer) clearInterval(codeExpiryTimer);
        if (registrationCheckInterval) clearInterval(registrationCheckInterval);
    }

    function updateSteps(activeStep) {
        $('.step').removeClass('active completed');

        for (let i = 1; i <= 4; i++) {
            if (i < activeStep) {
                $(`#step${i}`).addClass('completed');
            } else if (i === activeStep) {
                $(`#step${i}`).addClass('active');
            }
        }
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
        $('#errorMessage').html(`<i class="bi bi-exclamation-triangle me-2"></i>${message}`)
            .removeClass('d-none')
            .addClass('animate__animated animate__fadeIn');
        setTimeout(() => $('#errorMessage').fadeOut(), 5000);
    }

    function showSuccess(message) {
        $('#successMessage').html(`<i class="bi bi-check-circle me-2"></i>${message}`)
            .removeClass('d-none')
            .addClass('success-animation');
    }

    function hideMessages() {
        $('#errorMessage, #successMessage').addClass('d-none');
    }

    function handleAjaxError(xhr) {
        let message = 'Erreur de connexion';
        if (xhr.responseJSON && xhr.responseJSON.message) {
            message = xhr.responseJSON.message;
        }
        showError(message);
    }

    // Fonction globale pour copier le username
    window.copyBotUsername = function () {
        const username = botUsername;
        navigator.clipboard.writeText('@' + username).then(() => {
            showSuccess('Username copié !');
        });
    };

    // Fonction globale pour retourner
    window.goBackToPhone = function () {
        clearTimers();
        $('#registrationSection, #codeSection').fadeOut(300, function () {
            $('#phoneSection').fadeIn(300);
            updateSteps(1);
            $('#telegramPhone').focus();
        });
    };
});