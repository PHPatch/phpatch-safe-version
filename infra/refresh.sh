#!/bin/bash
# Creates the refresh on AWS: every six hours Amazon EventBridge Scheduler runs a
# small AWS Lambda function, which starts an Amplify production build to collect
# fresh records and has the app recheck every client site as soon as they are up.
# Half an hour later it rechecks again, in case the build was slow.
# Run this from the repository's root in AWS CloudShell, in the app's Region.
# Running it again updates everything in place.
# To email alerts too, name a sender that Amazon SES has confirmed:
#   ALERT_FROM=alerts@example.com ALERT_REPLY_TO=help@example.com bash infra/refresh.sh
set -euo pipefail
APP=phpatch-safe-version
NAME=$APP-daily-refresh
REGION=${AWS_REGION:-us-east-2}
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
FUNCTION=arn:aws:lambda:$REGION:$ACCOUNT:function:$NAME
export AWS_PAGER=""

# role <name> <service that may use it> <action> <resources as JSON>
role() {
  local trust='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"'$2'"},"Action":"sts:AssumeRole","Condition":{"StringEquals":{"aws:SourceAccount":"'$ACCOUNT'"}}}]}'
  [ "$2" = lambda.amazonaws.com ] && trust='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
  if aws iam get-role --role-name "$1" >/dev/null 2>&1; then
    aws iam update-assume-role-policy --role-name "$1" --policy-document "$trust"
  else
    aws iam create-role --role-name "$1" --assume-role-policy-document "$trust" >/dev/null
  fi
  aws iam put-role-policy --role-name "$1" --policy-name start-production-build \
    --policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"'$3'","Resource":'$4'}]}'
}
# The function can only start builds of this app's production environment.
E=arn:aws:amplifygen3:$REGION:$ACCOUNT:app/$APP
role "$NAME" lambda.amazonaws.com amplifygen3:CreateDeployment '["'$E'","'$E'/environment/production","'$E'/environment/production/*"]'
# The schedule can only run that function.
role "$NAME-schedule" scheduler.amazonaws.com lambda:InvokeFunction '["'$FUNCTION'"]'
sleep 12

zip=$(mktemp -d)/f.zip
(cd "$(dirname "$0")" && python3 -m zipfile -c "$zip" refresh.py)

# The app and the function share one secret. It is made here, once, and never shown.
token=$(aws lambda get-function-configuration --function-name "$NAME" --query 'Environment.Variables.WATCH_TOKEN' --output text 2>/dev/null || true)
if [ -z "$token" ] || [ "$token" = None ]; then
  token=$(openssl rand -hex 32)
  printf %s "$token" | aws amplifygen3 var set WATCH_TOKEN --secret -e production --app "$APP" >/dev/null
  echo "The app reads its new secret from the next production build on."
fi
# Keep the sender from the last run unless a new one is given.
from=${ALERT_FROM:-$(aws lambda get-function-configuration --function-name "$NAME" --query 'Environment.Variables.ALERT_FROM' --output text 2>/dev/null || true)}
[ "$from" = None ] && from=
reply=${ALERT_REPLY_TO:-$(aws lambda get-function-configuration --function-name "$NAME" --query 'Environment.Variables.ALERT_REPLY_TO' --output text 2>/dev/null || true)}
[ "$reply" = None ] && reply=
if [ -n "$from" ]; then
  # The function can send as this one address only.
  aws iam put-role-policy --role-name "$NAME" --policy-name send-alerts --policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"ses:SendEmail","Resource":"arn:aws:ses:'$REGION':'$ACCOUNT':*","Condition":{"StringEquals":{"ses:FromAddress":"'$from'"}}}]}'
fi
settings=$(mktemp); trap 'rm -f "$settings"' EXIT
printf '{"Variables":{"APP":"%s","WATCH_TOKEN":"%s","ALERT_FROM":"%s","ALERT_REPLY_TO":"%s"}}' "$APP" "$token" "$from" "$reply" > "$settings"

if aws lambda get-function --function-name "$NAME" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$NAME" --zip-file "fileb://$zip" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$NAME"
  aws lambda update-function-configuration --function-name "$NAME" --handler refresh.handler --timeout 800 --environment "file://$settings" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$NAME"
else
  aws lambda create-function --function-name "$NAME" --runtime python3.13 --handler refresh.handler --timeout 800 \
    --role "arn:aws:iam::$ACCOUNT:role/$NAME" --environment "file://$settings" --zip-file "fileb://$zip" >/dev/null
fi
aws lambda wait function-active-v2 --function-name "$NAME"
# One try only: every build downloads the Wordfence feed, which allows about one download per 30 minutes.
aws lambda put-function-event-invoke-config --function-name "$NAME" --maximum-retry-attempts 0 >/dev/null

# schedule <name> <minute> <job>
schedule() {
  local target='{"Arn":"'$FUNCTION'","RoleArn":"arn:aws:iam::'$ACCOUNT':role/'$NAME'-schedule","RetryPolicy":{"MaximumRetryAttempts":0},"Input":"{\"do\":\"'$3'\"}"}'
  local verb=create-schedule
  aws scheduler get-schedule --name "$1" >/dev/null 2>&1 && verb=update-schedule
  aws scheduler $verb --name "$1" --schedule-expression "cron($2 4,10,16,22 * * ? *)" \
    --schedule-expression-timezone America/New_York --flexible-time-window Mode=OFF --target "$target" >/dev/null
  aws scheduler get-schedule --name "$1" --query '{Schedule:ScheduleExpression,Zone:ScheduleExpressionTimezone,State:State,Input:Target.Input}'
}
schedule "$NAME" 17 build
schedule "$NAME-recheck" 47 recheck
