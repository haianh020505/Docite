from unittest.mock import Mock, patch

import pytest

from app.core.config import settings
from app.core.email import send_password_reset_email


def test_sends_otp_email_over_configured_smtp() -> None:
    with (
        patch.object(settings, "smtp_host", "smtp.example.test"),
        patch.object(settings, "smtp_port", 587),
        patch.object(settings, "smtp_username", "mailer"),
        patch.object(settings, "smtp_password", "secret"),
        patch.object(settings, "smtp_sender", "no-reply@example.test"),
        patch("app.core.email.smtplib.SMTP") as smtp_class,
    ):
        smtp = Mock()
        smtp_class.return_value.__enter__.return_value = smtp

        send_password_reset_email("person@example.test", "123456")

        smtp_class.assert_called_once_with("smtp.example.test", 587, timeout=10)
        smtp.starttls.assert_called_once_with()
        smtp.login.assert_called_once_with("mailer", "secret")
        message = smtp.send_message.call_args.args[0]
        assert message["To"] == "person@example.test"
        assert "123456" in message.get_content()


def test_missing_smtp_configuration_raises_without_otp() -> None:
    with (
        patch.object(settings, "smtp_host", ""),
        pytest.raises(RuntimeError, match="SMTP is not configured") as error,
    ):
        send_password_reset_email("person@example.test", "123456")

    assert "123456" not in str(error.value)
