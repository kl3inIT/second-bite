// coverage:ignore-file
// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, unused_import, invalid_annotation_target, unnecessary_import

import 'package:freezed_annotation/freezed_annotation.dart';

part 'report_key_body.freezed.dart';
part 'report_key_body.g.dart';

@Freezed()
abstract class ReportKeyBody with _$ReportKeyBody {
  const factory ReportKeyBody({
    required DateTime createdAt,

    /// The address or username of the admin who made it; empty once that account is deleted
    required String createdBy,
    required String id,
    required String name,

    /// The key's first eight characters, to tell it apart
    required String prefix,

    /// When it was last used, to the hour; absent until it is
    DateTime? lastUsedAt,

    /// Absent while it works
    DateTime? revokedAt,
  }) = _ReportKeyBody;

  factory ReportKeyBody.fromJson(Map<String, Object?> json) =>
      _$ReportKeyBodyFromJson(json);
}
