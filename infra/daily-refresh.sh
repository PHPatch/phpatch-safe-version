#!/bin/bash
# Creates the daily refresh on AWS: Amazon EventBridge Scheduler starts a new
# Amplify production build every morning, and the build collects fresh data.
# Run it once in AWS CloudShell, in the app's Region. Running it again updates it.
set -euo pipefail
APP=phpatch-safe-version
NAME=$APP-daily-refresh
REGION=${AWS_REGION:-us-east-2}
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
export AWS_PAGER=""

trust=$(cat <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"scheduler.amazonaws.com"},"Action":"sts:AssumeRole",
 "Condition":{"StringEquals":{"aws:SourceAccount":"$ACCOUNT"}}}]}
JSON
)
# The role can do one thing: start a build of this app's production environment.
policy=$(cat <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"amplifygen3:CreateDeployment",
 "Resource":["arn:aws:amplifygen3:$REGION:$ACCOUNT:app/$APP","arn:aws:amplifygen3:$REGION:$ACCOUNT:app/$APP/environment/production","arn:aws:amplifygen3:$REGION:$ACCOUNT:app/$APP/environment/production/*"]}]}
JSON
)
if aws iam get-role --role-name "$NAME" >/dev/null 2>&1; then
  aws iam update-assume-role-policy --role-name "$NAME" --policy-document "$trust"
else
  aws iam create-role --role-name "$NAME" --assume-role-policy-document "$trust" --description "Starts the daily build of $APP" >/dev/null
  sleep 12
fi
aws iam put-role-policy --role-name "$NAME" --policy-name start-production-build --policy-document "$policy"

input='{"AppName":"'$APP'","EnvironmentName":"production","Description":"Daily data refresh","SourceConfig":{"GitSource":{"GitRef":"live"}}}'
target=$(python3 -c 'import json,sys; print(json.dumps({"Arn":"arn:aws:scheduler:::aws-sdk:amplifygen3:createDeployment","RoleArn":sys.argv[1],"Input":sys.argv[2],"RetryPolicy":{"MaximumRetryAttempts":0}}))' \
  "arn:aws:iam::$ACCOUNT:role/$NAME" "$input")
# No retries: every build downloads the Wordfence feed, which allows about one download per 30 minutes.
verb=create-schedule
aws scheduler get-schedule --name "$NAME" >/dev/null 2>&1 && verb=update-schedule
aws scheduler $verb --name "$NAME" --schedule-expression "${SCHEDULE:-cron(17 4 * * ? *)}" \
  --schedule-expression-timezone America/New_York --flexible-time-window Mode=OFF --target "$target"
aws scheduler get-schedule --name "$NAME" --query '{Schedule:ScheduleExpression,Zone:ScheduleExpressionTimezone,State:State}'
