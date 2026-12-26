#!/bin/bash
# Creates the daily refresh on AWS: every morning Amazon EventBridge Scheduler runs
# a small AWS Lambda function, which starts a new Amplify production build. The
# build collects fresh data. Run this from the repository's root in AWS CloudShell,
# in the app's Region. Running it again updates everything in place.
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
(cd "$(dirname "$0")" && python3 -m zipfile -c "$zip" start_build.py)
if aws lambda get-function --function-name "$NAME" >/dev/null 2>&1; then
  aws lambda update-function-code --function-name "$NAME" --zip-file "fileb://$zip" >/dev/null
else
  aws lambda create-function --function-name "$NAME" --runtime python3.13 --handler start_build.handler --timeout 30 \
    --role "arn:aws:iam::$ACCOUNT:role/$NAME" --environment "Variables={APP=$APP}" --zip-file "fileb://$zip" >/dev/null
fi
aws lambda wait function-active-v2 --function-name "$NAME"
# One try only: every build downloads the Wordfence feed, which allows about one download per 30 minutes.
aws lambda put-function-event-invoke-config --function-name "$NAME" --maximum-retry-attempts 0 >/dev/null

target='{"Arn":"'$FUNCTION'","RoleArn":"arn:aws:iam::'$ACCOUNT':role/'$NAME'-schedule","RetryPolicy":{"MaximumRetryAttempts":0}}'
verb=create-schedule
aws scheduler get-schedule --name "$NAME" >/dev/null 2>&1 && verb=update-schedule
aws scheduler $verb --name "$NAME" --schedule-expression "cron(17 4 * * ? *)" \
  --schedule-expression-timezone America/New_York --flexible-time-window Mode=OFF --target "$target" >/dev/null
aws scheduler get-schedule --name "$NAME" --query '{Schedule:ScheduleExpression,Zone:ScheduleExpressionTimezone,State:State}'
