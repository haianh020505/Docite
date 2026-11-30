"""Minimal SMTP delivery for password reset messages."""

import smtplib
from email.message import EmailMessage

from app.core.config import settings


def send_password_reset_email(recipient: str, otp: str) -> None:
    if not settings.smtp_host or not settings.smtp_sender:
        raise RuntimeError("SMTP is not configured")

    message = EmailMessage()
    message["Subject"] = "Mã xác nhận đặt lại mật khẩu Docite"
    message["From"] = settings.smtp_sender
    message["To"] = recipient
    message.set_content(
        "Bạn đã yêu cầu đặt lại mật khẩu Docite.\n\n"
        f"Mã xác nhận của bạn là: {otp}\n"
        f"Mã có hiệu lực trong {settings.password_reset_otp_minutes} phút.\n\n"
        "Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này."
    )

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
            smtp.starttls()
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        raise RuntimeError("Unable to send password reset email") from exc
