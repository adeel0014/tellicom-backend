#!/bin/bash
      syncing_ecr_repo="${ORG}-${ACCOUNT}-${ENV}-syncing-apis-images"
      if ! aws ecr describe-repositories --repository-names "$syncing_ecr_repo" --profile $ORG-$ENV-$ACCOUNT >/dev/null 2>&1; then
        aws ecr create-repository --repository-name "$syncing_ecr_repo" --region "$AWS_DEFAULT_REGION" --profile $ORG-$ENV-$ACCOUNT
      fi
      # cd ..
      ls
      js_directory="./lambda_functions/syncingAPIs/describe"

      cd "$js_directory" || exit
      aws ecr get-login-password --region $AWS_DEFAULT_REGION --profile $ORG-$ENV-$ACCOUNT | docker login --username AWS --password-stdin $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com

      #for js_file in "describeAndSaveAgentHierarchyGroup.js" "describeAndSaveHoursOfOperation.js" "describeAndSaveQueue.js" "describeAndSaveQuickConnect.js" "describeAndSaveRoutingProfile.js" "describeAndSaveUser.js"; do
      for js_file in *.js; do
        folder_name=$(echo "${js_file%.*}" | tr '[:upper:]' '[:lower:]')
        js_file_lowercase=$(echo "$js_file" | tr '[:upper:]' '[:lower:]')

        mkdir "$folder_name"

        mv "$js_file" "$folder_name/$js_file_lowercase"

        cd "$folder_name" || exit

        echo "FROM $AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/${ORG}-${ACCOUNT}-${ENV}-ecr-lambda-layer-repo:lambda-layer-$version" > Dockerfile
        echo "COPY $js_file_lowercase ./" >> Dockerfile
        echo "CMD [\"$folder_name.handler\"]" >> Dockerfile

        docker build -t "$folder_name" .

        docker tag "$folder_name" "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$syncing_ecr_repo:$folder_name-$version"

        docker push "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_DEFAULT_REGION.amazonaws.com/$syncing_ecr_repo:$folder_name-$version"

        cd ..

        rm -rf $folder_name
      done