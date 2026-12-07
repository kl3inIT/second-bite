// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:freezed_annotation/freezed_annotation.dart';

import 'report_key_body.dart';

part 'created_report_key_output_body.freezed.dart';
part 'created_report_key_output_body.g.dart';

@Freezed()
abstract class CreatedReportKeyOutputBody with _$CreatedReportKeyOutputBody {
  const factory CreatedReportKeyOutputBody({
    /// The key, sent as Authorization: Bearer; shown only here, as only its SHA-256 is kept
    required String key,
    required ReportKeyBody reportKey,
  }) = _CreatedReportKeyOutputBody;

  factory CreatedReportKeyOutputBody.fromJson(Map<String, Object?> json) =>
      _$CreatedReportKeyOutputBodyFromJson(json);
}
