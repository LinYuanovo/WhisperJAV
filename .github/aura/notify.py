"""Optional TLS SMTP delivery; GitHub's native failure notifications also apply."""
from email.message import EmailMessage
import json
import os
import smtplib
import ssl


def send():
    keys = ('AURA_SMTP_HOST', 'AURA_SMTP_USER', 'AURA_SMTP_PASSWORD', 'AURA_MAIL_FROM', 'AURA_MAIL_TO')
    configured = [bool(os.getenv(key)) for key in keys]
    if not any(configured):
        print('SMTP not configured. Enable GitHub Actions failure email in your account notification settings.')
        return False
    if not all(configured):
        raise ValueError('Incomplete SMTP secrets: configure HOST, USER, PASSWORD, MAIL_FROM and MAIL_TO')
    port = int(os.getenv('AURA_SMTP_PORT') or '465')
    if port not in (465, 587):
        raise ValueError('SMTP must use TLS port 465 or STARTTLS port 587')
    repo = os.environ['GITHUB_REPOSITORY']
    url = f'https://github.com/{repo}/actions/runs/{os.environ["GITHUB_RUN_ID"]}'
    results = json.loads(os.getenv('AURA_JOB_RESULTS') or '{}')
    failures = ', '.join(name for name, state in results.items() if state.get('result') == 'failure')
    message = EmailMessage()
    message['Subject'] = f'[Aura update failed] {repo}: {failures or "workflow"}'
    message['From'], message['To'] = os.environ['AURA_MAIL_FROM'], os.environ['AURA_MAIL_TO']
    message.set_content(f'Aura upstream update failed.\n\nFailed jobs: {failures}\nDetails: {url}\n\n'
                        'Inspect the failing step for merge conflicts, compatibility, packaging or publication errors. '
                        'A build failure does not update the fork. A publication failure may occur after the fork '
                        'has advanced; check the run summary and draft release before retrying.\n')
    context = ssl.create_default_context()
    client = smtplib.SMTP_SSL(os.environ['AURA_SMTP_HOST'], port, timeout=30, context=context) if port == 465 else smtplib.SMTP(os.environ['AURA_SMTP_HOST'], port, timeout=30)
    with client:
        if port == 587:
            client.starttls(context=context)
        client.login(os.environ['AURA_SMTP_USER'], os.environ['AURA_SMTP_PASSWORD'])
        client.send_message(message)
    print('Failure email submitted to SMTP server.')
    return True


if __name__ == '__main__':
    send()
