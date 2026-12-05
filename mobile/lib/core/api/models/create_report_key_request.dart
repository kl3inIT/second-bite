// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:freezed_annotation/freezed_annotation.dart';

part 'create_report_key_request.freezed.dart';
part 'create_report_key_request.g.dart';

@Freezed()
abstract class CreateReportKeyRequest with _$CreateReportKeyRequest {
  const factory CreateReportKeyRequest({
    /// What the key is for, such as the bot that sends the daily report
    required String name,
  }) = _CreateReportKeyRequest;

  factory CreateReportKeyRequest.fromJson(Map<String, Object?> json) =>
      _$CreateReportKeyRequestFromJson(json);
}
